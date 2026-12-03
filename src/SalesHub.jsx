import { useState, useEffect, useRef, Fragment } from "react";
import { PublicClientApplication } from "@azure/msal-browser";
import { MsalProvider, useMsal, useIsAuthenticated } from "@azure/msal-react";

// ─── Microsoft 365 Auth Config ───────────────────────────────────────────────
const MSAL_CONFIG = {
  auth: {
    clientId:    "38c76329-7a64-4851-951f-467e18289eec",
    authority:   "https://login.microsoftonline.com/6d052b13-5a73-4ae7-90b4-a5b916b60e44",
    redirectUri: window.location.origin,
  },
  cache: { cacheLocation:"sessionStorage", storeAuthStateInCookie:false },
};
const LOGIN_SCOPES = { scopes:["User.Read"] };
const msalInstance = new PublicClientApplication(MSAL_CONFIG);

// ─── Supabase Config ─────────────────────────────────────────────────────────
const SB_URL = "https://ikydiyzdzhghrcalsgwy.supabase.co";
const SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imlr" +
  "eWRpeXpkemhnaHJjYWxzZ3d5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM4ODAzOTUsImV4cCI6" +
  "MjA4OTQ1NjM5NX0.pMZU3dChnZwgCjsPG9n7VaG3BC9pVoVmCeCwy6ECyCA";

const sbHeaders = { "Content-Type":"application/json", "apikey":SB_KEY, "Authorization":`Bearer ${SB_KEY}` };

// Generic Supabase helpers
const sbGet = async (table) => {
  const res = await fetch(`${SB_URL}/rest/v1/${table}?select=*&order=updated_at.asc`, { headers:sbHeaders });
  if (!res.ok) {
    const err = await res.text().catch(()=>"");
    throw new Error(`[${table}] ${res.status}: ${err}`);
  }
  return res.json();
};
// 저장 실패 보관소 — 실패한 항목을 기억해 두었다가 "다시 시도"로 재전송
const sbFailed = new Map(); // "table|id" → { op, table, id, data }
const sbRun = async (op, table, id, data) => {
  const key = `${table}|${id}`;
  try {
    const res = op === "upsert"
      ? await fetch(`${SB_URL}/rest/v1/${table}`, { method:"POST", headers:{ ...sbHeaders, "Prefer":"resolution=merge-duplicates" }, body: JSON.stringify({ id, data }) })
      : await fetch(`${SB_URL}/rest/v1/${table}?id=eq.${id}`, { method:"DELETE", headers:sbHeaders });
    if (!res.ok) {
      const err = await res.text().catch(()=>"");
      throw new Error(`${res.status} ${String(err).slice(0,120)}`);
    }
    sbFailed.delete(key);
  } catch (e) {
    console.error(`[sb ${op}:${table}]`, e);
    sbFailed.set(key, { op, table, id, data });
    throw new Error(`[DB] ${table} 저장 실패: ${e.message}`);
  }
};
const sbUpsert = async (table, id, data) => {
  if (!id || data === null || data === undefined) {
    console.warn(`[sbUpsert:${table}] id 또는 data가 없어 저장 건너뜀`, { id, data });
    return;
  }
  return sbRun("upsert", table, id, data);
};
const sbDelete = (table, id) => sbRun("delete", table, id);
const retrySbFailed = async () => {
  for (const it of [...sbFailed.values()]) {
    try { await sbRun(it.op, it.table, it.id, it.data); } catch {}
  }
};
// 연결 상태 확인
const sbPing = async () => {
  try {
    const res = await fetch(`${SB_URL}/rest/v1/opps?select=id&limit=1`, { headers:sbHeaders });
    return res.ok;
  } catch { return false; }
};

// ─── Design Tokens ───────────────────────────────────────────────────────────
const THEMES = {
  light: {
    // 배경 레이어
    bg:"#F4F5F7", surface:"#FFFFFF", surfaceUp:"#F8F9FB", border:"#E4E6EA",
    // 포인트
    accent:"#2563EB", accentSoft:"rgba(37,99,235,0.07)", accentGlow:"rgba(37,99,235,0.18)",
    // 시맨틱
    green:"#15803D", greenSoft:"rgba(21,128,61,0.08)",
    yellow:"#B45309", yellowSoft:"rgba(180,83,9,0.08)",
    red:"#C62828",   redSoft:"rgba(198,40,40,0.08)",
    purple:"#64748B", purpleSoft:"rgba(100,116,139,0.08)",
    cyan:"#475569",   cyanSoft:"rgba(71,85,105,0.08)",
    // 텍스트
    text:"#1A202C", textMuted:"#5B6472", textDim:"#646C79",
    // 컴포넌트
    navBg:"#FFFFFF", navBorder:"#E4E6EA",
    inputBg:"#F8F9FB",
    modalOverlay:"rgba(15,23,42,0.5)",
    shadow:"0 1px 4px rgba(0,0,0,.06), 0 1px 2px rgba(0,0,0,.04)",
    shadowHover:"0 0 0 2px rgba(37,99,235,0.18), 0 8px 24px rgba(0,0,0,.10)",
    shadowModal:"0 24px 60px rgba(0,0,0,.18)",
    // 버튼 텍스트
    btnText:"#FFFFFF", accentHover:"#1D4ED8",
  },
  dark: {
    // 배경 레이어 — GitHub Dark 수준
    bg:"#0D1117", surface:"#161B22", surfaceUp:"#21262D", border:"#3D444D",
    // 포인트 — 다크에서 더 밝게
    accent:"#58A6FF", accentSoft:"rgba(88,166,255,0.15)", accentGlow:"rgba(88,166,255,0.30)",
    // 시맨틱 — WCAG AA 기준 충족 밝기
    green:"#3FB950",  greenSoft:"rgba(63,185,80,0.15)",
    yellow:"#E3B341", yellowSoft:"rgba(227,179,65,0.15)",
    red:"#F85149",    redSoft:"rgba(248,81,73,0.15)",
    purple:"#C9D1D9", purpleSoft:"rgba(201,209,217,0.10)",
    cyan:"#A8B1C2",   cyanSoft:"rgba(168,177,194,0.10)",
    // 텍스트 — 다크에서 충분한 contrast
    text:"#E6EDF3",       // 주 텍스트 — 거의 흰색
    textMuted:"#C9D1D9",  // 보조 텍스트 — 밝은 회색
    textDim:"#8B949E",    // 힌트 텍스트 — 중간 회색 (이전보다 밝음)
    // 컴포넌트
    navBg:"#161B22", navBorder:"#3D444D",
    inputBg:"#21262D",
    modalOverlay:"rgba(0,0,0,0.7)",
    shadow:"0 1px 4px rgba(0,0,0,.4), 0 1px 2px rgba(0,0,0,.3)",
    shadowHover:"0 0 0 2px rgba(88,166,255,0.30), 0 8px 24px rgba(0,0,0,.5)",
    shadowModal:"0 24px 60px rgba(0,0,0,.6)",
    btnText:"#0D1117", accentHover:"#79B8FF", // 다크: 밝은 배경 버튼 위에는 어두운 글씨 (대비 7:1)
  },
};

// 전역 테마 상태 (모듈 레벨 — 컴포넌트 어디서든 접근)
let _theme = (typeof localStorage !== "undefined" && localStorage.getItem("sh-theme")) || "light";
let _listeners = [];
const getC = () => THEMES[_theme];
let C = getC();
const setTheme = (t) => {
  _theme = t;
  C = getC();
  if (typeof localStorage !== "undefined") localStorage.setItem("sh-theme", t);
  _listeners.forEach(fn => fn(t));
};
const useTheme = () => {
  const [t, sT] = useState(_theme);
  useEffect(() => {
    const fn = (newT) => { sT(newT); };
    _listeners.push(fn);
    return () => { _listeners = _listeners.filter(f=>f!==fn); };
  }, []);
  return [t, setTheme];
};

// ─── Theme Toggle Button ──────────────────────────────────────────────────────
const GLOBAL_A11Y_CSS = (accent) => `
  button:focus-visible, a:focus-visible, select:focus-visible, input:focus-visible, textarea:focus-visible, [role="button"]:focus-visible {
    outline: 2px solid ${accent} !important; outline-offset: 2px !important;
  }
  /* 한글은 글자 단위가 아니라 단어(띄어쓰기) 단위로 줄바꿈, 너무 긴 단어만 예외적으로 끊음 */
  *, *::before, *::after { word-break: keep-all; overflow-wrap: break-word; }
  @media (max-width: 1500px) { .sh-date { display: none !important; } }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }
  }
`;

function ThemeToggle() {
  const [theme, setT] = useTheme();
  const isDark = theme === "dark";
  return (
    <button
      onClick={()=>setT(isDark?"light":"dark")}
      title={isDark?"라이트 모드로 전환":"다크 모드로 전환"}
      style={{
        width:36, height:36, borderRadius:8, border:`1px solid ${C.border}`,
        background:C.surfaceUp, cursor:"pointer", display:"flex", alignItems:"center",
        justifyContent:"center", fontSize:16, transition:"all .2s",
        color:C.textMuted,
      }}>
      {isDark ? "☀️" : "🌙"}
    </button>
  );
}

// ─── i18n — 다국어 지원 ──────────────────────────────────────────────────────

const STAGES = [
  { id:"리드",          label:"리드",          prob:5,   color:"#9CA3AF" },
  { id:"초기접촉",      label:"초기접촉",      prob:15,  color:"#6B7280" },
  { id:"기술협의",      label:"기술협의",      prob:30,  color:"#3B82F6" },
  { id:"초도견적",      label:"초도견적",      prob:45,  color:"#2563EB" },
  { id:"재견적",        label:"재견적",        prob:60,  color:"#1E40AF" },
  { id:"견적검토/협상", label:"견적검토/협상", prob:80,  color:"#1D4ED8" },
  { id:"수주확정",      label:"수주확정",      prob:100, color:"#16A34A" },
  { id:"손실",          label:"손실",          prob:0,   color:"#DC2626" },
];
// ─── Business Units ──────────────────────────────────────────────────────────
const BUSINESS_UNITS = [
  { id:"산업용S/G",        color:"#1D4ED8" },
  { id:"2차전지/반도체EPC", color:"#374151" },
  { id:"리튬소재",          color:"#065F46" },
  { id:"신사업",            color:"#92400E" },
];
const ACTIVE_STAGES = STAGES.filter(s=>s.id!=="손실");

// 다크모드 색상 보정 헬퍼 — 어두운 색을 밝게
const stageColor = (color) => {
  if (_theme !== "dark") return color;
  const darkMap = {
    "#9CA3AF":"#CDD5E0",
    "#6B7280":"#B0BAC7",
  };
  return darkMap[color] || color;
};

const buColor = (color) => {
  if (_theme !== "dark") return color;
  const darkMap = {
    "#1D4ED8":"#60A5FA",
    "#374151":"#9CA3AF",
    "#065F46":"#34D399",
    "#92400E":"#FBBF24",
  };
  return darkMap[color] || color;
};

// ─── 영업기회 유형 ────────────────────────────────────────────────────────────
const OPP_TYPES = [
  { id:"일반수주",    label:"일반수주",    color:"#2563EB", icon:"📦" },
  { id:"고객사등록",  label:"고객사등록",  color:"#059669", icon:"🏭" },
  { id:"초도품납품",  label:"초도품납품",  color:"#D97706", icon:"🔬" },
];

// ─── AVL 등록 상태 ────────────────────────────────────────────────────────────
const AVL_STATUS = [
  { id:"미등록",  label:"미등록",  color:"#6B7280", bg:"rgba(107,114,128,0.08)" },
  { id:"심사중",  label:"심사중",  color:"#D97706", bg:"rgba(217,119,6,0.10)"   },
  { id:"등록완료",label:"등록완료",color:"#16A34A", bg:"rgba(22,163,74,0.10)"   },
];
// ─── 신사업 개발(사업 검토) 트랙 — 수주 영업과 단계·합계를 분리 ───────────────
const DEV_STAGES = [
  { id:"사전검토",        label:"사전검토 (시장·기술)", prob:0, color:"#6B7280" },
  { id:"사업검토",        label:"사업검토 (타당성)",    prob:0, color:"#2563EB" },
  { id:"파트너/고객협의", label:"파트너/고객협의",      prob:0, color:"#7C3AED" },
  { id:"사업화결정",      label:"사업화 결정 (완료)",   prob:0, color:"#16A34A" },
  { id:"보류/중단",       label:"보류/중단",            prob:0, color:"#DC2626" },
];
const isDev       = (o) => o?.track === "dev";
const stagesOf    = (o) => isDev(o) ? DEV_STAGES : STAGES;
const lostStageOf = (o) => isDev(o) ? "보류/중단" : "손실";
const wonStageOf  = (o) => isDev(o) ? "사업화결정" : "수주확정";
const STAGE_MAP = Object.fromEntries([...STAGES, ...DEV_STAGES].map(s=>[s.id,s]));

// 구 단계명 → 신 단계명 매핑 (기존 데이터 호환)
const STAGE_LEGACY_MAP = {
  "니즈파악":  "기술협의",
  "제안":      "초도견적",
  "협상":      "견적검토/협상",
  "계약완료":  "수주확정",
  "초기 접촉": "초기접촉",
  "니즈 파악": "기술협의",
};
const resolveStage = (stage) => {
  if (!stage) return "리드";
  if (STAGE_MAP[stage]) return stage;
  return STAGE_LEGACY_MAP[stage] || stage;
};

const STAGE_STRATEGY = {
  "리드":           { icon:"🎯", tips:["잠재 고객 정보 조사 및 구매 담당자 파악","고객사 업황 및 현재 사용 제품/공급사 파악","접촉 방법 결정 (소개/전시회/콜드콜)","연락처 확보 및 초기 접촉 시도"] },
  "초기접촉":       { icon:"🤝", tips:["첫 미팅 목표 명확히 설정 (소개 → 니즈 파악)","회사 및 주요 제품 라인업 소개 자료 준비","고객 현황 및 Pain Point 탐색 질문 준비","이해관계자 파악 (구매/기술/경영진)"] },
  "기술협의":       { icon:"🔬", tips:["고객 기술 스펙 및 요구사항 상세 파악","당사 제품의 기술 적합성 검토 및 확인","샘플 또는 기술 자료 제출","경쟁사 제품 대비 기술 차별화 포인트 정리"] },
  "초도견적":       { icon:"📋", tips:["고객 요구 스펙 기반 견적서 작성","납기, MOQ, 결제조건 등 주요 조건 포함","내부 원가 검토 및 마진 확인","경쟁사 가격 수준 파악 후 전략적 가격 설정"] },
  "재견적":         { icon:"🔄", tips:["고객 피드백 기반 견적 조정 포인트 파악","가격 조정 가능 범위 내부 승인","스펙 변경 시 원가 재산출","재견적 제출 시 변경 사항 명확히 표기"] },
  "견적검토/협상":  { icon:"⚖️", tips:["양보 한계선 사전 설정 (가격·납기·결제조건)","경쟁사 대비 우리의 강점 재강조","구매팀 외 기술팀·경영진 라인 동시 공략","최종 계약 조건 합의 후 PO 요청"] },
  "수주확정":       { icon:"🎉", tips:["PO 또는 계약서 수령 및 내부 공유","납기 일정 확정 및 생산/물류팀 전달","첫 납품 품질 확인 철저히","레퍼런스 확보 및 추가 물량 확대 기회 탐색"] },
  "손실":           { icon:"📌", tips:["패인 원인 분석 (가격/기술/납기/경쟁사)","향후 재접촉 가능 시점 평가","경쟁사 선정 이유 파악 및 대응 전략 수립","관계 유지 활동 지속 (정기 연락, 신제품 안내)"] },
};

Object.assign(STAGE_STRATEGY, {
  "사전검토":        { icon:"🔎", tips:["시장 규모·성장성과 경쟁 구도 조사","필요 기술·원료·공정 요건 파악","내부 역량·자원 갭 정리","검토를 이어갈지 판단할 기준 설정"] },
  "사업검토":        { icon:"📊", tips:["수익성·투자비·회수기간 등 사업성 분석","기술·인허가·규제 타당성 확인","핵심 가정과 리스크 정리","내부 보고·의사결정 자료 준비"] },
  "파트너/고객협의": { icon:"🤝", tips:["후보 파트너·수요처 접촉 및 니즈 확인","역할·수익 배분 등 조건 협의","NDA·MOU 등 문서 검토","협의 결과를 사업성 분석에 반영"] },
  "사업화결정":      { icon:"✅", tips:["최종 의사결정 결과와 근거 기록","실행 조직·일정·예산 확정","영업/사업부로 인계 계획 수립"] },
  "보류/중단":       { icon:"⏸", tips:["보류/중단 사유 기록","재개 조건과 재검토 시점 정리","배운 점 공유"] },
});

const MAJOR_ACT_TYPES = ["방문미팅","화상회의","제안발표","협상미팅","계약서검토"]; // 결과/다음 단계 입력 대상
const ACT_TYPES = ["방문미팅","전화통화","화상회의","이메일","식사미팅","제안발표","협상미팅","계약서검토","기타"];
const PRI_CFG   = { "높음":C.red, "중간":"#D97706", "낮음":C.textMuted };
const FILE_TYPES= ["제안서","계약서","견적서","기술자료","기타"];
const FILE_CLR  = { "제안서":C.accent,"계약서":C.green,"견적서":C.yellow,"기술자료":C.purple,"기타":C.textMuted };
const FILE_ICO  = { "제안서":"📄","계약서":"📋","견적서":"💰","기술자료":"🔬","기타":"📁" };
const DB_CONTACT_TYPES = ["방문미팅","전화통화","화상회의","이메일","식사미팅","계약체결","기타"];

// ─── Seed — Opportunities ───────────────────────────────────────────────────
const INIT_OPPS = [];

// ─── Seed — Accounts / DB / Meetings / Actions ──────────────────────────────
const INIT_CLIENTS = [];

const INIT_DB = {};

const INIT_MEETINGS = [];

const INIT_ACTIONS = [];

// ─── Quarterly Goals ─────────────────────────────────────────────────────────
const INIT_GOALS = {
  "2025": { Q1:0, Q2:0, Q3:0, Q4:0 },
  "2026": { Q1:0, Q2:0, Q3:0, Q4:0 },
};
const fmt    = n => !n ? "–" : n >= 100000000 ? `${(n/100000000).toFixed(1)}억` : `${(n/10000).toFixed(0)}만`;
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const today  = () => localDate(); // 한국시간(로컬) 기준 날짜
const isLate = d  => d && d < today();
const uid    = () => Math.random().toString(36).slice(2,9);

// ─── Atoms ────────────────────────────────────────────────────────────────────
function StagePill({ stage, size="sm" }) {
  const s  = STAGE_MAP[stage] || {};
  const sc = stageColor(s.color);
  const pad = size==="md" ? "4px 12px" : "3px 9px";
  const fs  = size==="md" ? 12 : 11;
  return <span style={{ display:"inline-flex", alignItems:"center", gap:5, padding:pad, borderRadius:20, fontSize:fs, fontWeight:700, color:sc, background:`${sc}18`, border:`1px solid ${sc}40` }}>
    <span style={{ width:5, height:5, borderRadius:"50%", background:sc, flexShrink:0 }}/>{s.label}
  </span>;
}

function ProbBar({ value, stage }) {
  const s  = STAGE_MAP[stage] || {};
  const sc = stageColor(s.color);
  return <div style={{ display:"flex", alignItems:"center", gap:8 }}>
    <div style={{ flex:1, height:4, background:C.border, borderRadius:2, overflow:"hidden" }}>
      <div style={{ width:`${value}%`, height:"100%", background:sc||C.accent, borderRadius:2 }}/>
    </div>
    <span style={{ fontSize:12, color:sc||C.accent, fontWeight:700, minWidth:34 }}>{value}%</span>
  </div>;
}

function Card({ children, style={}, onClick }) {
  const [h,sH] = useState(false);
  return <div role="button" tabIndex={0} onClick={onClick} role={onClick?"button":undefined} tabIndex={onClick?0:undefined} onMouseEnter={()=>onClick&&sH(true)} onMouseLeave={()=>sH(false)} style={{
    background:C.surface, border:`1px solid ${h?C.accent:C.border}`, borderRadius:12, padding:"18px 22px",
    transition:"border-color .2s, box-shadow .2s, background .3s", cursor:onClick?"pointer":"default",
    boxShadow:h?C.shadowHover:C.shadow,
    ...style,
  }}>{children}</div>;
}

const _modalStack = [];
function Modal({ title, onClose, children }) {
  const dirty  = useRef(false);
  const boxRef = useRef(null);
  const tryClose = () => {
    if (dirty.current && !window.confirm("입력 중인 내용이 있습니다.\n저장하지 않고 닫을까요?")) return;
    onClose();
  };
  const closeRef = useRef(tryClose);
  closeRef.current = tryClose;

  useEffect(() => {
    const token = {};
    _modalStack.push(token);
    const prevFocus = document.activeElement;
    const box = boxRef.current;
    if (box && !box.contains(document.activeElement)) box.focus();
    const onKey = (e) => {
      if (_modalStack[_modalStack.length - 1] !== token) return;
      if (e.key === "Escape") { e.stopPropagation(); closeRef.current(); return; }
      if (e.key === "Tab" && box) {
        const f = box.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === box)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const i = _modalStack.indexOf(token); if (i >= 0) _modalStack.splice(i, 1);
      try { prevFocus && prevFocus.focus && prevFocus.focus(); } catch {}
    };
  }, []);

  // 바깥 영역 클릭으로는 닫히지 않음 (작성 중 내용 보호) — Esc 또는 ✕ 사용
  return <div style={{ position:"fixed", inset:0, background:"rgba(15,23,42,.45)", zIndex:500, display:"flex", alignItems:"center", justifyContent:"center", padding:24 }}>
    <div ref={boxRef} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onInput={()=>{ dirty.current = true; }}
      style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:16, width:"100%", maxWidth:700, maxHeight:"88vh", overflow:"auto", padding:"28px 32px", boxShadow:C.shadowModal, outline:"none" }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:24 }}>
        <h2 style={{ margin:0, fontSize:18, fontWeight:700, color:C.text }}>{title}</h2>
        <button onClick={tryClose} aria-label="닫기" style={{ background:"none", border:"none", color:C.textMuted, cursor:"pointer", fontSize:20, padding:4 }} aria-label="닫기">✕</button>
      </div>
      {children}
    </div>
  </div>;
}

function Inp({ label, value, onChange, type="text", multiline, placeholder, minHeight }) {
  const fid = useRef("f" + Math.random().toString(36).slice(2, 9)).current;
  const [composing, setComposing] = useState(false);
  const [localVal,  setLocalVal]  = useState(value);

  // 외부 value 변경 시 동기화 (IME 조합 중이 아닐 때만)
  useEffect(() => {
    if (!composing) setLocalVal(value);
  }, [value, composing]);

  const s = {
    width:"100%", background:C.inputBg, border:`1px solid ${C.border}`,
    borderRadius:8, padding:"10px 14px", color:C.text, fontSize:14,
    outline:"none", resize:multiline?"vertical":"none",
    minHeight: multiline ? (minHeight||100) : "auto",
    fontFamily:"inherit", boxSizing:"border-box", lineHeight:1.7,
    transition:"border-color .15s, background .3s",
  };

  return <div style={{ marginBottom:16 }}>
    {label && <label htmlFor={fid} style={{ display:"block", fontSize:12, color:C.textMuted, marginBottom:6, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase" }}>{label}</label>}
    {multiline ? (
      <textarea
        id={fid}
        value={localVal}
        onChange={e => {
          setLocalVal(e.target.value);
          if (!composing) onChange(e.target.value);
        }}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={e => {
          setComposing(false);
          setLocalVal(e.target.value);
          onChange(e.target.value);
        }}
        placeholder={placeholder}
        style={s}
      />
    ) : (
      <input
        id={fid}
        type={type}
        value={localVal}
        onChange={e => {
          setLocalVal(e.target.value);
          if (!composing) onChange(e.target.value);
        }}
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={e => {
          setComposing(false);
          setLocalVal(e.target.value);
          onChange(e.target.value);
        }}
        placeholder={placeholder}
        style={s}
      />
    )}
  </div>;
}

function Sel({ label, value, onChange, options=[] }) {
  const fid = useRef("s" + Math.random().toString(36).slice(2, 9)).current;
  return <div style={{ marginBottom:16 }}>
    {label&&<label htmlFor={fid} style={{ display:"block", fontSize:12, color:C.textMuted, marginBottom:6, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase" }}>{label}</label>}
    <select id={fid} value={value} onChange={e=>onChange(e.target.value)} style={{ width:"100%", background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 14px", color:C.text, fontSize:14, outline:"none" }}>
      {(options||[]).map((o,i)=>{
        const val = typeof o === "object" ? (o.value ?? "") : o;
        const lbl = typeof o === "object" ? (o.label ?? o.value ?? "") : o;
        return <option key={String(val)+i} value={val}>{lbl}</option>;
      })}
    </select>
  </div>;
}

// ── 승인된 SalesHub 사용자 목록 (담당자 선택용, 세션 내 1회 로드·캐시) ──
let _salesUsersCache = null, _salesUsersPromise = null;
function useSalesUsers() {
  const [users, setUsers] = useState(_salesUsersCache || []);
  useEffect(() => {
    if (_salesUsersCache) return;
    if (!_salesUsersPromise) {
      _salesUsersPromise = fetch(`${SB_URL}/rest/v1/allowed_users?approved=eq.true&select=email,name`, { headers:sbHeaders })
        .then(r => r.json())
        .then(rows => { if (Array.isArray(rows)) _salesUsersCache = rows.map(u => (u.name && u.name !== u.email) ? u.name : u.email.split("@")[0]).filter(Boolean); return _salesUsersCache; })
        .catch(() => null)
        .finally(() => { _salesUsersPromise = null; });
    }
    let alive = true;
    _salesUsersPromise.then(v => { if (alive && v) setUsers(v); });
    return () => { alive = false; };
  }, []);
  return users;
}

function OwnerSelect({ label="담당자", value, onChange }) {
  const users = useSalesUsers();
  if (users.length === 0) return <Inp label={label} value={value||""} onChange={onChange} placeholder="이름"/>;
  const names = value && !users.includes(value) ? [value, ...users] : users; // 기존 값(목록에 없는 이름)도 보존
  return <Sel label={label} value={value||""} onChange={onChange}
    options={[{ value:"", label:"— 선택 —" }, ...names.map(n=>({ value:n, label:n }))]}/>;
}

function Btn({ children, onClick, variant="primary", size="md", style:sty={} }) {
  const [h,sH]=useState(false);
  const base={ border:"none", borderRadius:8, cursor:"pointer", fontWeight:600, fontSize:size==="sm"?12:14, padding:size==="sm"?"5px 12px":"10px 20px", transition:"all .15s", fontFamily:"inherit", ...sty };
  const V={ primary:{background:h?C.accentHover:C.accent,color:C.btnText}, ghost:{background:h?C.surfaceUp:"transparent",color:C.textMuted,border:`1px solid ${C.border}`}, danger:size==="sm"?{background:h?C.red:"transparent",color:h?C.btnText:C.red,border:`1px solid ${h?C.red:C.red+"55"}`}:{background:C.red,color:C.btnText,filter:h?"brightness(1.12)":"none"}, success:{background:C.green,color:C.btnText,filter:h?"brightness(1.12)":"none"} };
  return <button onMouseEnter={()=>sH(true)} onMouseLeave={()=>sH(false)} onClick={onClick} style={{...base,...V[variant]}}>{children}</button>;
}

function SL({ children }) {
  return <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".08em", textTransform:"uppercase", marginBottom:12 }}>{children}</div>;
}

// ── Tooltip ───────────────────────────────────────────────────────────────────
function Tooltip({ text, children }) {
  const [show, setShow] = useState(false);
  const [pos,  setPos]  = useState({ top:0, left:0 });
  const ref = useState(null);

  return (
    <span style={{ position:"relative", display:"inline-flex", alignItems:"center" }}
      onMouseEnter={e=>{ setShow(true); const r=e.currentTarget.getBoundingClientRect(); setPos({top:r.bottom+6, left:r.left}); }}
      onMouseLeave={()=>setShow(false)}>
      {children}
      {show && (
        <div style={{
          position:"fixed", top:pos.top, left:pos.left, zIndex:999,
          background:C.surface, border:`1px solid ${C.border}`,
          borderRadius:8, padding:"8px 12px", fontSize:12, color:C.textMuted,
          maxWidth:240, lineHeight:1.6, boxShadow:C.shadowModal,
          pointerEvents:"none", whiteSpace:"pre-wrap",
        }}>
          {text}
        </div>
      )}
    </span>
  );
}

function TabBar({ tabs, active, onChange }) {
  return <div style={{ display:"flex", gap:0, borderBottom:`1px solid ${C.border}`, marginBottom:24 }}>
    {tabs.map(t=><button key={t.id} onClick={()=>onChange(t.id)} style={{ padding:"10px 18px", background:"none", border:"none", cursor:"pointer", borderBottom:`2px solid ${active===t.id?C.accent:"transparent"}`, marginBottom:-1, color:active===t.id?C.accent:C.textMuted, fontWeight:active===t.id?700:500, fontSize:13, fontFamily:"inherit", whiteSpace:"nowrap" }}>
      {t.label}{t.count!=null?` (${t.count})`:""}
    </button>)}
  </div>;
}

// ─── PIPELINE ─────────────────────────────────────────────────────────────────

// Opportunity Form Modal
function ClientSearchInput({ clients, value, onChange }) {
  const [query,  setQuery]  = useState("");
  const [open,   setOpen]   = useState(false);
  const [focused,setFocus]  = useState(false);

  const selected = clients.find(c => String(c.id) === String(value));
  const filtered = clients.filter(c =>
    !query || c.name.toLowerCase().includes(query.toLowerCase()) ||
    (c.industry||"").toLowerCase().includes(query.toLowerCase()) ||
    (c.owner||"").toLowerCase().includes(query.toLowerCase())
  ).slice(0, 8);

  const handleSelect = (c) => {
    onChange(c.id);
    setQuery("");
    setOpen(false);
  };

  return (
    <div style={{ position:"relative", marginBottom:16 }}>
      <label style={{ display:"block", fontSize:12, color:C.textMuted, marginBottom:6, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase" }}>고객사</label>
      {/* Input box */}
      <div style={{ display:"flex", alignItems:"center", background:C.surfaceUp, border:`1px solid ${focused?C.accent:C.border}`, borderRadius:8, padding:"10px 14px", gap:8, transition:"border-color .15s" }}>
        <span style={{ fontSize:13, color:C.textMuted }}>🔍</span>
        <input
          value={open ? query : (selected?.name || "")}
          onChange={e=>{ setQuery(e.target.value); setOpen(true); }}
          onFocus={()=>{ setFocus(true); setOpen(true); setQuery(""); }}
          onBlur={()=>{ setFocus(false); setTimeout(()=>setOpen(false), 150); }}
          placeholder="고객사명 검색..."
          style={{ background:"none", border:"none", outline:"none", fontSize:14, color:C.text, width:"100%", fontFamily:"inherit" }}
        />
        {selected && !open && (
          <span style={{ fontSize:12, background:C.accentSoft, color:C.accent, padding:"2px 8px", borderRadius:8, fontWeight:700, flexShrink:0 }}>
            {selected.industry}
          </span>
        )}
      </div>

      {/* Dropdown */}
      {open && (
        <div style={{ position:"absolute", top:"calc(100% + 4px)", left:0, right:0, background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, boxShadow:"0 8px 24px rgba(0,0,0,.12)", zIndex:300, overflow:"hidden" }}>
          {filtered.length === 0 ? (
            <div style={{ padding:"16px", textAlign:"center", fontSize:13, color:C.textMuted }}>검색 결과 없음</div>
          ) : (
            filtered.map(c => (
              <div key={c.id} onMouseDown={()=>handleSelect(c)}
                style={{ display:"flex", alignItems:"center", gap:12, padding:"10px 14px", cursor:"pointer", borderBottom:`1px solid ${C.border}`, background: String(c.id)===String(value) ? C.accentSoft : "transparent" }}
                onMouseEnter={e=>e.currentTarget.style.background=C.surfaceUp}
                onMouseLeave={e=>e.currentTarget.style.background=String(c.id)===String(value)?C.accentSoft:"transparent"}
              >
                <div style={{ width:30, height:30, borderRadius:8, background:C.accentSoft, display:"flex", alignItems:"center", justifyContent:"center", fontSize:13, fontWeight:800, color:C.accent, flexShrink:0 }}>
                  {c.name[0]}
                </div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:13, fontWeight:600, color:C.text }}>{c.name}</div>
                  <div style={{ fontSize:12, color:C.textMuted }}>{c.industry} · {c.owner} 담당</div>
                </div>
                {String(c.id)===String(value) && <span style={{ fontSize:12, color:C.accent }}>✓</span>}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ─── 의사결정 구조 상수 ────────────────────────────────────────────────────────
const STAKEHOLDER_ROLES     = ["결정권자","예산권자","실무담당","기술검토","챔피언","영향력자"];
const STAKEHOLDER_AFFINITY  = [
  { id:"우호적",  icon:"🟢", color:"#16A34A" },
  { id:"중립",    icon:"⚪", color:"#6B7280" },
  { id:"부정적",  icon:"🔴", color:"#DC2626" },
  { id:"미파악",  icon:"❓", color:"#D97706" },
];

function StakeholderEditor({ stakeholders=[], onChange }) {
  const [adding, setAdding] = useState(false);
  const [form,   setForm]   = useState({ name:"", title:"", role:"실무담당", affinity:"미파악" });

  const add = () => {
    if (!form.name.trim()) return;
    onChange([...stakeholders, { ...form, id:uid() }]);
    setForm({ name:"", title:"", role:"실무담당", affinity:"미파악" });
    setAdding(false);
  };
  const remove = (id) => onChange(stakeholders.filter(s=>s.id!==id));
  const update  = (id, key, val) => onChange(stakeholders.map(s=>s.id===id?{...s,[key]:val}:s));

  return (
    <div style={{ marginBottom:16 }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:10 }}>
        <label style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase" }}>의사결정 구조</label>
        {!adding && <button onClick={()=>setAdding(true)} style={{ fontSize:12, color:C.accent, background:C.accentSoft, border:`1px solid ${C.accent}30`, borderRadius:6, padding:"3px 10px", cursor:"pointer", fontFamily:"inherit", fontWeight:600 }}>+ 추가</button>}
      </div>

      {/* 기존 담당자 목록 */}
      {stakeholders.length > 0 && (
        <div style={{ display:"grid", gap:6, marginBottom:adding?10:0 }}>
          {stakeholders.map(s => {
            const aff = STAKEHOLDER_AFFINITY.find(a=>a.id===s.affinity) || STAKEHOLDER_AFFINITY[3];
            return (
              <div key={s.id} style={{ display:"flex", alignItems:"center", gap:10, padding:"10px 12px", background:C.surfaceUp, border:`1px solid ${C.border}`, borderRadius:8 }}>
                {/* 우호도 */}
                <span style={{ fontSize:14, flexShrink:0 }}>{aff.icon}</span>
                {/* 이름/직책 */}
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:13, fontWeight:700, color:C.text }}>{s.name}</div>
                  <div style={{ fontSize:12, color:C.textMuted }}>{s.title}</div>
                </div>
                {/* 역할 뱃지 */}
                <span style={{ fontSize:12, background:`${aff.color}12`, color:aff.color, padding:"2px 8px", borderRadius:10, fontWeight:700, flexShrink:0 }}>{s.role}</span>
                {/* 우호도 변경 */}
                <select value={s.affinity} onChange={e=>update(s.id,"affinity",e.target.value)}
                  style={{ fontSize:12, background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:6, padding:"3px 6px", color:C.text, outline:"none", cursor:"pointer" }}>
                  {STAKEHOLDER_AFFINITY.map(a=><option key={a.id} value={a.id}>{a.icon} {a.id}</option>)}
                </select>
                <button onClick={()=>remove(s.id)} style={{ background:"none", border:"none", color:C.textDim, cursor:"pointer", fontSize:13, flexShrink:0 }} aria-label="닫기">✕</button>
              </div>
            );
          })}
        </div>
      )}

      {stakeholders.length === 0 && !adding && (
        <div style={{ textAlign:"center", padding:"14px", background:C.surfaceUp, border:`1.5px dashed ${C.border}`, borderRadius:8, fontSize:12, color:C.textDim }}>
          의사결정 관계자를 추가하세요
        </div>
      )}

      {/* 새 담당자 입력 폼 */}
      {adding && (
        <div style={{ padding:"12px 14px", background:C.accentSoft, border:`1px solid ${C.accent}30`, borderRadius:10 }}>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 12px" }}>
            <div style={{ marginBottom:10 }}>
              <label style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase", display:"block", marginBottom:5 }}>이름</label>
              <input value={form.name} onChange={e=>setForm(p=>({...p,name:e.target.value}))} placeholder="홍길동"
                autoFocus style={{ width:"100%", background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:7, padding:"8px 12px", color:C.text, fontSize:13, outline:"none", boxSizing:"border-box" }}/>
            </div>
            <div style={{ marginBottom:10 }}>
              <label style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase", display:"block", marginBottom:5 }}>직책</label>
              <input value={form.title} onChange={e=>setForm(p=>({...p,title:e.target.value}))} placeholder="구매팀장"
                style={{ width:"100%", background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:7, padding:"8px 12px", color:C.text, fontSize:13, outline:"none", boxSizing:"border-box" }}/>
            </div>
            <div style={{ marginBottom:10 }}>
              <label style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase", display:"block", marginBottom:5 }}>역할</label>
              <select value={form.role} onChange={e=>setForm(p=>({...p,role:e.target.value}))}
                style={{ width:"100%", background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:7, padding:"8px 12px", color:C.text, fontSize:13, outline:"none" }}>
                {STAKEHOLDER_ROLES.map(r=><option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div style={{ marginBottom:10 }}>
              <label style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase", display:"block", marginBottom:5 }}>우호도</label>
              <select value={form.affinity} onChange={e=>setForm(p=>({...p,affinity:e.target.value}))}
                style={{ width:"100%", background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:7, padding:"8px 12px", color:C.text, fontSize:13, outline:"none" }}>
                {STAKEHOLDER_AFFINITY.map(a=><option key={a.id} value={a.id}>{a.icon} {a.id}</option>)}
              </select>
            </div>
          </div>
          <div style={{ display:"flex", gap:8, justifyContent:"flex-end" }}>
            <button onClick={()=>setAdding(false)} style={{ padding:"7px 14px", borderRadius:7, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:12, cursor:"pointer", fontFamily:"inherit" }}>취소</button>
            <button onClick={add} style={{ padding:"7px 14px", borderRadius:7, border:"none", background:C.accent, color:"#fff", fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>추가</button>
          </div>
        </div>
      )}
    </div>
  );
}

function OppFormModal({ opp, clients, onSave, onClose, track }) {
  const dev = track === "dev" || opp?.track === "dev";
  const blank = {
    name:"", accountId:clients[0]?.id||"", owner:"",
    businessUnit:dev?"":BUSINESS_UNITS[0].id, oppType:dev?"":"일반수주", ...(dev?{track:"dev"}:{}),
    stage:dev?"사전검토":"리드", value:"", probability:dev?0:10, closeDate:"",
    competitors:"", source:"영업팀 발굴", strategyNote:"",
    stakeholders:[], revenueDate:"",
  };
  const [f,sF]       = useState(opp ? { ...opp, value:String(opp.value), stakeholders:opp.stakeholders||[] } : blank);
  const [users, setUsers] = useState([]);
  const s=k=>v=>sF(p=>({...p,[k]:v}));
  const handleStageChange = (stage) => { sF(p=>({...p, stage, probability:STAGE_MAP[stage]?.prob||p.probability})); };

  useEffect(()=>{
    (async()=>{
      try {
        const res  = await fetch(`${SB_URL}/rest/v1/allowed_users?approved=eq.true&select=email,name`, { headers:sbHeaders });
        const rows = await res.json();
        if (Array.isArray(rows)) setUsers(rows);
      } catch(e){}
    })();
  },[]);

  return <Modal title={dev?(opp?"신사업 개발 과제 수정":"신사업 개발 과제 추가"):(opp?"영업기회 수정":"영업기회 추가")} onClose={onClose}>
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
      {/* 영업기회명 */}
      <div style={{ gridColumn:"1/-1" }}>
        <Inp label={dev?"과제명":"영업기회명"} value={f.name} onChange={s("name")} placeholder={dev?"예: 수소 연료전지 소재 사업 검토":"예: 삼성전자 2025 소재 공급"}/>
      </div>

      {/* 고객사 */}
      <div style={{ gridColumn:"1/-1" }}>
        <ClientSearchInput clients={clients} value={f.accountId} onChange={v=>sF(p=>({...p,accountId:v}))}/>
      </div>

      {/* 담당자 */}
      <div style={{ marginBottom:16 }}>
        <label style={{ display:"block", fontSize:12, color:C.textMuted, marginBottom:6, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase" }}>담당자 (강원에너지)</label>
        {users.length > 0 ? (
          <select value={f.owner} onChange={e=>sF(p=>({...p,owner:e.target.value}))} style={{ width:"100%", background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 14px", color:C.text, fontSize:14, outline:"none" }}>
            <option value="">— 선택 —</option>
            {users.map(u=>{
              const displayName = (u.name && u.name !== u.email) ? u.name : u.email.split("@")[0];
              return <option key={u.email} value={displayName}>{displayName}</option>;
            })}
          </select>
        ) : (
          <input value={f.owner} onChange={e=>sF(p=>({...p,owner:e.target.value}))} placeholder="담당자 이름"
            style={{ width:"100%", background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 14px", color:C.text, fontSize:14, outline:"none", boxSizing:"border-box" }}/>
        )}
      </div>

      {!dev && <>
      <Sel label="사업부" value={f.businessUnit||BUSINESS_UNITS[0].id} onChange={s("businessUnit")} options={BUSINESS_UNITS.map(b=>({value:b.id,label:b.id}))}/>

      {/* 영업기회 유형 */}
      <div style={{ gridColumn:"1/-1", marginBottom:16 }}>
        <label style={{ display:"block", fontSize:12, color:C.textMuted, marginBottom:8, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase" }}>영업기회 유형</label>
        <div style={{ display:"flex", gap:8 }}>
          {OPP_TYPES.map(tp=>(
            <button key={tp.id} type="button" onClick={()=>sF(p=>({...p,oppType:tp.id}))}
              style={{ flex:1, padding:"10px 12px", borderRadius:8, border:`1.5px solid ${f.oppType===tp.id?tp.color:C.border}`, background:f.oppType===tp.id?`${tp.color}10`:"transparent", color:f.oppType===tp.id?tp.color:C.textMuted, fontSize:13, fontWeight:700, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", gap:6 }}>
              <span>{tp.icon}</span>{tp.label}
            </button>
          ))}
        </div>
      </div>

      </>}

      <Sel label={dev?"진행 단계":"영업 단계"} value={f.stage} onChange={handleStageChange} options={(dev?DEV_STAGES:STAGES).map(s=>s.id)}/>
      {!dev && <Inp label="확률 (%)" type="number" value={f.probability} onChange={v=>sF(p=>({...p,probability:Number(v)||0}))}/>}
      <Inp label={dev?"참고 금액 (원, 선택 · 영업 합계에 미포함)":"예상 금액 (원)"} type="number" value={f.value} onChange={v=>sF(p=>({...p,value:v.replace(/[^0-9]/g,"")}))} placeholder="숫자만 입력 (예: 100000000)"/>
      <Inp label={dev?"목표 완료일 (선택)":"예상 계약일"} type="date" value={f.closeDate} onChange={s("closeDate")}/>
      {!dev && <Inp label="경쟁사" value={f.competitors||""} onChange={s("competitors")} placeholder="A사, B사"/>}
      {!dev && <Sel label="영업 소스" value={f.source} onChange={s("source")} options={["영업팀 발굴","인바운드 문의","기존 거래","레퍼런스 소개","전시회 접촉","파트너사 소개"]}/>}
      {!dev && <Inp label="매출 인식 예정일" type="date" value={f.revenueDate||""} onChange={s("revenueDate")}/>}

      {/* 의사결정 구조 */}
      <div style={{ gridColumn:"1/-1" }}>
        <StakeholderEditor stakeholders={f.stakeholders} onChange={v=>sF(p=>({...p,stakeholders:v}))}/>
      </div>

      {/* 영업 전략 메모 */}
      <div style={{ gridColumn:"1/-1" }}>
        <Inp label="추진 전략" value={f.strategyNote||""} onChange={s("strategyNote")} multiline placeholder="이 딜의 핵심 전략, 유의사항 등"/>
      </div>
    </div>

    <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}>
      <Btn variant="ghost" onClick={onClose}>{"취소"}</Btn>
      <Btn onClick={()=>{
        const numVal = parseInt(String(f.value).replace(/[^0-9]/g,""), 10) || 0;
        onSave({
          ...f,
          value:        numVal,
          probability:  dev ? 0 : (Number(f.probability)||0),
          ...(dev ? { track:"dev" } : {}),
          id:           opp?.id||uid(),
          stageHistory: opp?.stageHistory||[],
          activities:   opp?.activities||[],
          files:        opp?.files||[],
          stageStrategies: opp?.stageStrategies||{},
          stakeholders: f.stakeholders||[],
        });
      }}>{"저장"}</Btn>
    </div>
  </Modal>;
}

// Stage move modal
const LOSS_REASONS = [
  "가격 경쟁력 부족",
  "납기 조건 불일치",
  "기술 스펙 미충족",
  "경쟁사 선정",
  "고객사 예산 삭감",
  "프로젝트 취소",
  "관계/신뢰도 부족",
  "의사결정 지연 후 포기",
  "기타",
];

function StageMoveModal({ opp, onSave, onClose }) {
  const [newStage,    setStage]   = useState(opp.stage);
  const [note,        setNote]    = useState("");
  const [prob,        setProb]    = useState(STAGE_MAP[opp.stage]?.prob||opp.probability);
  const [lossReason,  setLR]      = useState("");
  const [lossDetail,  setLD]      = useState("");
  const [lessonLearned, setLL]    = useState("");
  const isLoss = newStage === "손실";

  const handleStage = s => { setStage(s); setProb(STAGE_MAP[s]?.prob||0); };

  const handleSave = () => {
    const lossData = isLoss ? { lossReason, lossDetail, lessonLearned } : undefined;
    onSave(newStage, prob, note, lossData);
  };

  return <Modal title={isDev(opp)?"단계 변경":"영업 단계 변경"} onClose={onClose}>
    <div style={{ marginBottom:20 }}>
      <SL>현재 단계</SL>
      <StagePill stage={opp.stage} size="md"/>
    </div>
    <Sel label="변경할 단계" value={newStage} onChange={handleStage} options={stagesOf(opp).map(s=>s.id)}/>

    {!isLoss && <>
      {!isDev(opp) && <Inp label="변경 확률 (%)" type="number" value={prob} onChange={v=>setProb(Number(v))}/>}
      <Inp label="단계 변경 사유 / 메모" value={note} onChange={setNote} multiline placeholder="단계 변경 이유, 이 시점의 상황을 기록하세요"/>
    </>}

    {/* 손실 전용 섹션 */}
    {isLoss && (
      <div style={{ background:C.redSoft, border:`1px solid ${C.red}30`, borderRadius:12, padding:"18px 20px", marginBottom:16 }}>
        <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:16 }}>
          <span style={{ fontSize:18 }}>📌</span>
          <div>
            <div style={{ fontSize:14, fontWeight:700, color:C.red }}>손실 처리</div>
            <div style={{ fontSize:12, color:C.textMuted }}>손실 사유와 Lesson Learned를 기록해 다음 영업에 활용하세요</div>
          </div>
        </div>

        {/* 손실 사유 선택 */}
        <div style={{ marginBottom:14 }}>
          <label style={{ display:"block", fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase", marginBottom:8 }}>손실 사유</label>
          <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
            {LOSS_REASONS.map(r=>(
              <button key={r} onClick={()=>setLR(r)} style={{
                padding:"5px 12px", borderRadius:20, fontSize:12, fontWeight:600, cursor:"pointer",
                border:`1.5px solid ${lossReason===r?C.red:C.border}`,
                background:lossReason===r?`${C.red}18`:"transparent",
                color:lossReason===r?C.red:C.textMuted, transition:"all .15s",
              }}>{r}</button>
            ))}
          </div>
        </div>

        <Inp label="상세 사유" value={lossDetail} onChange={setLD} multiline minHeight={60} placeholder="경쟁사 선정이라면 어느 경쟁사에게 졌는지, 가격 문제라면 얼마나 차이났는지 등 구체적으로 기록하세요"/>
        <Inp label="Lesson Learned" value={lessonLearned} onChange={setLL} multiline minHeight={80} placeholder="다음에는 어떻게 달리 접근할 것인지, 이 딜에서 배운 점을 기록하세요"/>
        <Inp label="단계 변경 메모 (선택)" value={note} onChange={setNote} placeholder="추가 메모"/>
      </div>
    )}

    <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}>
      <Btn variant="ghost" onClick={onClose}>{"취소"}</Btn>
      <Btn variant={newStage==="수주확정"?"success":isLoss?"danger":"primary"} onClick={handleSave}>
        {isLoss ? "📌 손실 처리" : "단계 변경"}
      </Btn>
    </div>
  </Modal>;
}

// Activity Modal
// ─── Teams / Graph API 파일 업로드 ──────────────────────────────────────────
// 수주 영업: [강원에너지]영업본부  /  신사업 개발: [강원에너지]신사업추진
const TEAMS_TARGETS = {
  sales: { teamId:"eff66e69-78ea-4bf1-a479-42e1cccad3ed", channelId:"19:080dcefdb0104d86bb0d9dcfa295375a@thread.tacv2", teamName:"[강원에너지]영업본부",   channelName:"영업및외부활동보고서" },
  dev:   { teamId:"87bb33d7-0f08-455c-b004-2d8f22af2b45", channelId:"19:0fd31692d3df4f9390e808152afed3e1@thread.tacv2", teamName:"[강원에너지]신사업추진", channelName:"영업및외부활동보고서" },
};
const teamsTarget = (dev) => dev ? TEAMS_TARGETS.dev : TEAMS_TARGETS.sales;

const getGraphToken = async () => {
  const account = msalInstance.getAllAccounts()[0];
  if (!account) throw new Error("로그인 계정 없음");
  const scopes = ["Files.ReadWrite.All", "Sites.ReadWrite.All"];
  const res = await msalInstance.acquireTokenSilent({ scopes, account });
  return res.accessToken;
};

const graphGet = async (token, path) => {
  const res = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    headers: { Authorization:`Bearer ${token}`, "Content-Type":"application/json" },
  });
  if (!res.ok) throw new Error(`Graph GET ${path} failed: ${res.status}`);
  return res.json();
};

const graphPost = async (token, path, body) => {
  const res = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    method:"POST",
    headers:{ Authorization:`Bearer ${token}`, "Content-Type":"application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Graph POST ${path} failed: ${res.status}`);
  return res.json();
};

// 연도/월 폴더 없으면 자동 생성 후 파일 업로드
const uploadToTeams = async (file, date, dev=false) => {
  const T = teamsTarget(dev);
  const token = await getGraphToken();
  console.log("[Teams] 토큰 획득 성공");

  const teamId    = T.teamId;
  const channelId = T.channelId;

  // 1. 채널 전용 filesFolder 가져오기
  // /teams/{teamId}/channels/{channelId}/filesFolder 는
  // 해당 채널의 SharePoint 문서 폴더를 반환
  console.log("[Teams] 채널 파일 폴더 조회...");
  const filesFolder = await graphGet(token,
    `/teams/${teamId}/channels/${channelId}/filesFolder`
  );
  console.log("[Teams] 채널 폴더:", filesFolder.name, "| id:", filesFolder.id, "| path:", filesFolder.parentReference?.path);

  // driveId: 채널이 속한 SharePoint 드라이브
  const driveId    = filesFolder.parentReference?.driveId;
  const rootItemId = filesFolder.id; // 채널 폴더 루트

  if (!driveId) throw new Error("driveId를 가져올 수 없습니다. Graph API 권한을 확인하세요.");

  // 2. 연도/월 폴더 자동 생성
  const d     = new Date(date || today());
  const year  = String(d.getFullYear());
  const month = String(d.getMonth()+1).padStart(2,"0") + "월";
  console.log("[Teams] 저장 경로:", filesFolder.name, ">", year, ">", month);

  const ensureFolder = async (parentId, folderName) => {
    console.log(`[Teams] 폴더 확인: "${folderName}"`);
    try {
      const children = await graphGet(token,
        `/drives/${driveId}/items/${parentId}/children`
      );
      const existing = (children.value||[]).find(i => i.name === folderName && i.folder);
      if (existing) {
        console.log(`[Teams] 폴더 있음: "${folderName}" (${existing.id})`);
        return existing.id;
      }
    } catch(e) {
      console.warn("[Teams] 폴더 목록 조회 실패:", e.message);
    }
    // 없으면 생성
    console.log(`[Teams] 폴더 생성: "${folderName}"`);
    const created = await graphPost(token,
      `/drives/${driveId}/items/${parentId}/children`, {
        name: folderName,
        folder: {},
        "@microsoft.graph.conflictBehavior": "rename",
      }
    );
    console.log(`[Teams] 폴더 생성 완료: "${folderName}" (${created.id})`);
    return created.id;
  };

  const yearFolderId  = await ensureFolder(rootItemId, year);
  const monthFolderId = await ensureFolder(yearFolderId, month);

  // 3. 파일 업로드
  console.log("[Teams] 파일 업로드:", file.name, `(${file.size} bytes)`);
  const arrayBuffer = await file.arrayBuffer();
  const uploadRes   = await fetch(
    `https://graph.microsoft.com/v1.0/drives/${driveId}/items/${monthFolderId}:/${encodeURIComponent(file.name)}:/content`,
    {
      method:  "PUT",
      headers: { Authorization:`Bearer ${token}`, "Content-Type": file.type||"application/octet-stream" },
      body:    arrayBuffer,
    }
  );
  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    console.error("[Teams] 업로드 실패:", uploadRes.status, errText);
    throw new Error(`파일 업로드 실패 (${uploadRes.status}): ${errText}`);
  }
  const uploaded = await uploadRes.json();
  console.log("[Teams] 업로드 완료:", uploaded.webUrl);
  console.log("[Teams] 실제 저장 경로:", uploaded.parentReference?.path);

  const uploadPath = `${dev ? "신사업추진 › " : ""}${T.channelName} › ${year} › ${month}`;

  return {
    name:       uploaded.name,
    url:        uploaded.webUrl,
    size:       uploaded.size,
    uploadedAt: today(),
    uploadPath,
  };
};

// ─── 활동 내용 보고서형 표시 (RichText / ActivityBody) ───────────────────────
function RichText({ text, size=14, summaryFirst=true }) {
  const lines = String(text||"").split("\n").map(l=>l.replace(/\s+$/,"")).filter(l=>l.trim()!=="");
  if (lines.length===0) return null;
  const bulletRe = /^\s*([-•·*▪●○]|\d+[.)])\s+/;
  const isBullet = l => bulletRe.test(l);
  const hasBullets = lines.some(isBullet);
  return <div style={{ fontSize:size, color:C.text, lineHeight:1.7, wordBreak:"keep-all", overflowWrap:"break-word" }}>
    {lines.map((l,i)=>{
      if (isBullet(l)) {
        return <div key={i} style={{ display:"flex", gap:8, paddingLeft:4, marginTop:2 }}>
          <span style={{ color:C.accent, fontWeight:800, flexShrink:0 }}>•</span>
          <span>{l.replace(bulletRe,"")}</span>
        </div>;
      }
      const asSummary = summaryFirst && i===0 && (lines.length>1);
      return <div key={i} style={{ fontWeight:asSummary?700:400, marginTop:i>0&&hasBullets?6:(i>0?2:0) }}>{l}</div>;
    })}
  </div>;
}

function ActivityBody({ a, size=14, showRequest=true, showNext=true }) {
  const sec = (label, color, val) => val ? (
    <div style={{ marginTop:8, paddingLeft:10, borderLeft:`3px solid ${color}` }}>
      <div style={{ fontSize:Math.max(size-3,11), fontWeight:800, color, letterSpacing:".04em", marginBottom:2 }}>{label}</div>
      <RichText text={val} size={size} summaryFirst={false}/>
    </div>
  ) : null;
  return <div>
    <RichText text={a.content} size={size}/>
    {sec("✔ 결과", C.green, a.result)}
    {showNext && sec("➜ 다음 단계", C.accent, a.nextStep)}
    {showRequest && sec("💬 고객 요청", C.yellow, a.clientRequest)}
  </div>;
}

// ─── Activity Modal (Teams 업로드 포함) ──────────────────────────────────────
function ActivityModal({ act, onSave, onClose, dev=false }) {
  const [f,         sF]       = useState(act||{date:today(),type:"방문미팅",content:"",clientRequest:"",by:""});
  const [teamsFile,    setTF]    = useState(null);
  const [uploading,    setUL]    = useState(false);
  const [uploadResult, setUR]    = useState(act?.teamsFile||null);
  const [uploadErr,    setUE]    = useState("");
  const [draggingOver, setDraggingOver] = useState(false);
  const s = k => v => sF(p=>({...p,[k]:v}));

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) { setTF(file); setUR(null); setUE(""); }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDraggingOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) { setTF(file); setUR(null); setUE(""); }
  };

  const handleUpload = async () => {
    if (!teamsFile) return;
    setUL(true); setUE("");
    try {
      const result = await uploadToTeams(teamsFile, f.date, dev);
      setUR(result);
      setTF(null);
    } catch(e) {
      setUE(e.message || "업로드 실패");
    }
    setUL(false);
  };

  const handleSave = () => {
    const major = MAJOR_ACT_TYPES.includes(f.type);
    onSave({ ...f, result: major ? f.result : undefined, nextStep: major ? f.nextStep : undefined, id:act?.id||uid(), teamsFile:uploadResult||undefined });
  };

  return <Modal title={act?"활동 수정":"활동 기록"} onClose={onClose}>
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
      <Inp label="날짜" type="date" value={f.date} onChange={s("date")}/>
      <Sel label="유형" value={f.type} onChange={s("type")} options={ACT_TYPES}/>
      <div style={{ gridColumn:"1/-1" }}><Inp label="논의 내용" value={f.content} onChange={s("content")} multiline placeholder={"첫 줄은 한 줄 요약으로 적어주세요 (보고 시 굵게 표시)\n- 세부 내용은 '- '로 시작하면 글머리표로 보입니다"}/></div>
      {MAJOR_ACT_TYPES.includes(f.type) && <>
        <div style={{ gridColumn:"1/-1" }}><Inp label="결과 (선택)" value={f.result||""} onChange={s("result")} multiline placeholder="미팅/활동의 결과, 합의된 사항"/></div>
        <div style={{ gridColumn:"1/-1" }}><Inp label="다음 단계 (선택) — 주간 리포트 '추진 전략'에 표시됩니다" value={f.nextStep||""} onChange={s("nextStep")} multiline placeholder="향후 추진 전략, 후속 조치, 다음 일정 등"/></div>
      </>}
      <div style={{ gridColumn:"1/-1" }}>
        <Inp label="고객사 요청사항" value={f.clientRequest||""} onChange={s("clientRequest")} multiline placeholder="고객사에서 요청한 사항, 질문, 피드백 등을 기록하세요 (선택)"/>
      </div>
      <Inp label="담당자" value={f.by} onChange={s("by")}/>
    </div>

    {/* 외부활동보고서 Teams 업로드 — 모든 활동 유형 */}
    <div style={{ marginTop:16, background:C.surfaceUp, border:`1px solid ${C.border}`, borderRadius:10, padding:"16px 18px" }}>
        <div style={{ fontSize:12, fontWeight:700, color:C.textMuted, letterSpacing:".06em", textTransform:"uppercase", marginBottom:10 }}>
          📎 외부활동보고서 — Teams 업로드
        </div>

        {/* 업로드 완료 */}
        {uploadResult ? (
          <div style={{ display:"flex", alignItems:"center", gap:12, padding:"10px 14px", background:C.greenSoft, border:`1px solid ${C.green}30`, borderRadius:8 }}>
            <span style={{ fontSize:20 }}>✅</span>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontSize:13, fontWeight:600, color:C.green }}>{uploadResult.name}</div>
              <div style={{ fontSize:12, color:C.textMuted }}>
                {uploadResult.uploadPath || "Teams 업로드 완료"} · {uploadResult.uploadedAt}
              </div>
            </div>
            <a href={uploadResult.url} target="_blank" rel="noopener noreferrer"
              style={{ fontSize:12, color:C.accent, textDecoration:"none", border:`1px solid ${C.accent}30`, borderRadius:6, padding:"4px 10px", flexShrink:0 }}>
              열기
            </a>
            <button onClick={()=>setUR(null)} style={{ background:"none", border:"none", color:C.textDim, cursor:"pointer", fontSize:12 }} aria-label="닫기">✕</button>
          </div>
        ) : (
          <div>
            {/* 드래그앤드롭 + 클릭 파일 선택 영역 */}
            <label
              onDragOver={e=>{ e.preventDefault(); setDraggingOver(true); }}
              onDragLeave={()=>setDraggingOver(false)}
              onDrop={handleDrop}
              style={{
                display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center",
                gap:8, padding:"24px 16px",
                background: draggingOver ? C.accentSoft : C.surface,
                border:`2px dashed ${draggingOver ? C.accent : teamsFile ? C.accent : C.border}`,
                borderRadius:10, cursor:"pointer", transition:"all .15s",
                marginBottom:10,
              }}>
              <span style={{ fontSize:32 }}>{draggingOver ? "📂" : teamsFile ? "📄" : "📁"}</span>
              {teamsFile ? (
                <div style={{ textAlign:"center" }}>
                  <div style={{ fontSize:13, fontWeight:700, color:C.accent }}>{teamsFile.name}</div>
                  <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>
                    {(teamsFile.size/1024).toFixed(0)} KB · 클릭해서 다른 파일 선택
                  </div>
                </div>
              ) : (
                <div style={{ textAlign:"center" }}>
                  <div style={{ fontSize:13, fontWeight:600, color:draggingOver ? C.accent : C.text }}>
                    {draggingOver ? "여기에 놓으세요!" : "파일을 드래그하거나 클릭해서 선택"}
                  </div>
                  <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>
                    .docx, .doc, .pdf 지원
                  </div>
                </div>
              )}
              <input type="file" accept=".docx,.doc,.pdf" onChange={handleFileChange} style={{ display:"none" }}/>
            </label>

            {/* 업로드 버튼 / 로딩 */}
            {teamsFile && !uploading && (
              <button onClick={handleUpload} style={{
                width:"100%", padding:"11px", background:C.accent, color:"#fff",
                border:"none", borderRadius:8, fontSize:13, fontWeight:700,
                cursor:"pointer", fontFamily:"inherit", display:"flex",
                alignItems:"center", justifyContent:"center", gap:8,
              }}>
                <span>☁</span> Teams에 업로드
              </button>
            )}
            {uploading && (
              <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:10, padding:"12px", background:C.accentSoft, borderRadius:8, fontSize:13, color:C.accent, fontWeight:600 }}>
                <div style={{ width:16, height:16, border:`2px solid ${C.accentGlow}`, borderTop:`2px solid ${C.accent}`, borderRadius:"50%", animation:"spin 1s linear infinite" }}/>
                Teams에 업로드 중...
              </div>
            )}

            {/* 업로드 경로 안내 */}
            <div style={{ fontSize:12, color:C.textDim, marginTop:8, textAlign:"center" }}>
              저장 위치: {dev ? `${teamsTarget(true).teamName} › ` : ""}{teamsTarget(dev).channelName} › {new Date(f.date||today()).getFullYear()} › {String(new Date(f.date||today()).getMonth()+1).padStart(2,"0")}월
            </div>
            {/* 에러 */}
            {uploadErr && (
              <div style={{ marginTop:8, fontSize:12, color:C.red, background:C.redSoft, borderRadius:7, padding:"8px 12px" }}>
                ⚠ {uploadErr}
              </div>
            )}
          </div>
        )}
      </div>

    <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:16 }}>
      <Btn variant="ghost" onClick={onClose}>{"취소"}</Btn>
      <Btn onClick={handleSave}>{"저장"}</Btn>
    </div>
  </Modal>;
}

function FileModal2({ onSave, onClose }) {
  const [f,sF]=useState({name:"",url:"",type:"제안서",date:today()});
  const s=k=>v=>sF(p=>({...p,[k]:v}));
  return <Modal title="파일 추가" onClose={onClose}>
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
      <Inp label="파일명" value={f.name} onChange={s("name")} placeholder="파일명.pdf"/>
      <Sel label="유형" value={f.type} onChange={s("type")} options={FILE_TYPES}/>
      <div style={{ gridColumn:"1/-1" }}><Inp label="링크 URL" value={f.url} onChange={s("url")} placeholder="https://drive.google.com/..."/></div>
      <Inp label="날짜" type="date" value={f.date} onChange={s("date")}/>
    </div>
    <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}>
      <Btn variant="ghost" onClick={onClose}>{"취소"}</Btn>
      <Btn onClick={()=>f.name&&onSave({...f,id:uid()})}>추가</Btn>
    </div>
  </Modal>;
}

// ── KPI Grid (인라인 편집 가능) ───────────────────────────────────────────────
function KpiGrid({ opp, stageCfg, weighted, onUpdate }) {
  const [editing, setEditing] = useState(null);
  const [val, setVal]         = useState("");
  const [approvedUsers, setUsers] = useState([]);

  // allowed_users에서 승인된 사용자 목록 로드
  useEffect(() => {
    (async () => {
      try {
        const res  = await fetch(`${SB_URL}/rest/v1/allowed_users?approved=eq.true&select=email,name`, { headers:sbHeaders });
        const rows = await res.json();
        if (Array.isArray(rows)) setUsers(rows);
      } catch(e) {}
    })();
  }, []);

  const startEdit = (field, current) => {
    setEditing(field);
    setVal(field==="value" ? String(opp.value) : String(current||""));
  };

  const save = () => {
    if (editing === "value") {
      onUpdate({ value: parseInt(String(val).replace(/[^0-9]/g,""),10)||0 });
    } else if (editing === "probability") {
      onUpdate({ probability: Math.min(100,Math.max(0,parseInt(val)||0)) });
    } else if (editing === "closeDate") {
      onUpdate({ closeDate: val });
    } else if (editing === "businessUnit") {
      onUpdate({ businessUnit: val });
    } else if (editing === "owner") {
      onUpdate({ owner: val });
    }
    setEditing(null);
  };

  const handleKey = (e) => {
    if (e.key==="Enter") save();
    if (e.key==="Escape") setEditing(null);
  };

  const inputStyle = {
    background:C.inputBg, border:`1.5px solid ${C.accent}`, borderRadius:6,
    padding:"4px 8px", color:C.text, fontSize:14, fontWeight:700,
    outline:"none", width:"100%", fontFamily:"inherit", boxSizing:"border-box",
  };

  const buCfg = BUSINESS_UNITS.find(b=>b.id===opp.businessUnit);

  const cells = [
    {
      id:"value", label:"예상 수주 금액", color:C.accent, editable:true,
      display: fmt(opp.value),
      input: <input type="text" value={val} onChange={e=>setVal(e.target.value.replace(/[^0-9]/g,""))} onBlur={save} onKeyDown={handleKey} autoFocus style={inputStyle} placeholder="금액 (원)"/>,
    },
    {
      id:"weighted", label:"가중 매출", color:C.purple, editable:false,
      display: fmt(weighted),
    },
    {
      id:"probability", label:"성공 확률", color:stageCfg.color, editable:true,
      display: `${opp.probability}%`,
      input: <input type="number" min="0" max="100" value={val} onChange={e=>setVal(e.target.value)} onBlur={save} onKeyDown={handleKey} autoFocus style={{...inputStyle, width:80}} placeholder="0~100"/>,
    },
    {
      id:"closeDate", label:"예상 계약일", editable:true,
      color: isLate(opp.closeDate)&&opp.stage!=="수주확정" ? C.red : C.textMuted,
      display: opp.closeDate||"—",
      input: <input type="date" value={val} onChange={e=>setVal(e.target.value)} onBlur={save} onKeyDown={handleKey} autoFocus style={inputStyle}/>,
    },
    {
      id:"businessUnit", label:"사업부", editable:true,
      color: buCfg?.color || C.textMuted,
      display: opp.businessUnit||"—",
      input: (
        <select value={val} onChange={e=>setVal(e.target.value)} onBlur={save} autoFocus
          style={{...inputStyle, fontSize:12}}>
          {BUSINESS_UNITS.map(b=><option key={b.id} value={b.id}>{b.id}</option>)}
        </select>
      ),
    },
    {
      id:"owner", label:"담당자", editable:true,
      color: C.text,
      display: opp.owner||"—",
      input: approvedUsers.length > 0 ? (
        <select value={val} onChange={e=>setVal(e.target.value)} onBlur={save} autoFocus
          style={{...inputStyle, fontSize:12}}>
          <option value="">— 선택 —</option>
          {approvedUsers.map(u=>{
            const displayName = (u.name && u.name !== u.email) ? u.name : u.email.split("@")[0];
            return <option key={u.email} value={displayName}>{displayName}</option>;
          })}
        </select>
      ) : (
        <input value={val} onChange={e=>setVal(e.target.value)} onBlur={save} onKeyDown={handleKey} autoFocus style={inputStyle} placeholder="담당자 이름"/>
      ),
    },
  ];

  const shownCells = isDev(opp)
    ? cells.filter(c=>!["weighted","probability","businessUnit"].includes(c.id)).map(c=>c.id==="value"?{...c,label:"참고 금액"}:c.id==="closeDate"?{...c,label:"목표 완료일"}:c)
    : cells;
  return (
    <div style={{ display:"grid", gridTemplateColumns:`repeat(${shownCells.length},1fr)`, gap:12 }}>
      {shownCells.map(cell=>{
        const isBU = cell.id==="businessUnit";
        const buColor = isBU ? BUSINESS_UNITS.find(b=>b.id===opp.businessUnit)?.color : null;
        return (
          <div key={cell.id}
            onClick={()=>cell.editable&&editing!==cell.id&&startEdit(cell.id,
              cell.id==="closeDate"?opp.closeDate:
              cell.id==="probability"?opp.probability:
              cell.id==="businessUnit"?opp.businessUnit:
              cell.id==="owner"?opp.owner:
              opp.value)}
            style={{ background:isBU&&buColor?`${buColor}10`:C.surfaceUp, borderRadius:10, padding:"12px 14px", cursor:cell.editable?"pointer":"default", transition:"box-shadow .15s", border:`1px solid ${editing===cell.id?C.accent:isBU&&buColor?buColor+"30":"transparent"}` }}
            onMouseEnter={e=>{ if(cell.editable) e.currentTarget.style.boxShadow=`0 0 0 1px ${C.accentGlow}`; }}
            onMouseLeave={e=>{ e.currentTarget.style.boxShadow="none"; }}
          >
            <div style={{ display:"flex", alignItems:"center", gap:4, marginBottom:6 }}>
              <div style={{ fontSize:12, color:isBU&&buColor?buColor:C.textMuted, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase" }}>{cell.label}</div>
              {cell.editable && editing!==cell.id && <span style={{ fontSize:9, color:C.textDim }}>✏</span>}
            </div>
            {editing===cell.id ? (
              <div onClick={e=>e.stopPropagation()}>
                {cell.input}
                <div style={{ display:"flex", gap:4, marginTop:6 }}>
                  <button onClick={save} style={{ flex:1, padding:"3px", background:C.accent, color:"#fff", border:"none", borderRadius:4, fontSize:12, cursor:"pointer", fontWeight:700 }}>저장</button>
                  <button onClick={()=>setEditing(null)} style={{ flex:1, padding:"3px", background:C.border, color:C.textMuted, border:"none", borderRadius:4, fontSize:12, cursor:"pointer" }}>취소</button>
                </div>
              </div>
            ) : (
              <div style={{ fontSize:cell.id==="owner"||isBU?13:16, fontWeight:700, color:isBU&&buColor?buColor:cell.color, lineHeight:1.3 }}>{cell.display}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Strategy Editor ───────────────────────────────────────────────────────────
function StrategyEditor({ value, stageColor, tips, onSave, onCancel }) {
  const [text, setText] = useState(value || "");

  const applyTip = (tip) => {
    setText(prev => prev ? `${prev}\n• ${tip}` : `• ${tip}`);
  };

  return (
    <div>
      {/* Quick insert from tips */}
      <div style={{ marginBottom:10 }}>
        <div style={{ fontSize:12, color:C.textMuted, marginBottom:6, fontWeight:600 }}>추천 전략에서 빠르게 추가:</div>
        <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
          {tips.map((tip,i)=>(
            <button key={i} onClick={()=>applyTip(tip)} style={{ padding:"4px 10px", borderRadius:6, border:`1px solid ${stageColor}30`, background:`${stageColor}08`, color:stageColor, fontSize:12, cursor:"pointer", fontWeight:500, textAlign:"left" }}>
              + {tip.length > 24 ? tip.slice(0,24)+"…" : tip}
            </button>
          ))}
        </div>
      </div>

      {/* Text area */}
      <textarea
        value={text}
        onChange={e=>setText(e.target.value)}
        placeholder={`이 단계에서의 구체적인 영업 전략을 작성하세요.\n\n예:\n• 핵심 결정권자 집중 공략\n• 경쟁사 대비 우리의 강점 강조\n• 주간 팔로우업 일정 수립`}
        autoFocus
        style={{
          width:"100%", minHeight:160, background:C.surfaceUp,
          border:`1.5px solid ${stageColor}`, borderRadius:10,
          padding:"12px 14px", color:C.text, fontSize:13,
          lineHeight:1.8, outline:"none", resize:"vertical",
          fontFamily:"inherit", boxSizing:"border-box",
        }}
      />
      <div style={{ display:"flex", justifyContent:"flex-end", gap:8, marginTop:10 }}>
        <Btn variant="ghost" size="sm" onClick={onCancel}>{"취소"}</Btn>
        <Btn size="sm" onClick={()=>onSave(text)}>{"저장"}</Btn>
      </div>
    </div>
  );
}

// ── Lesson Learned 인라인 편집 ────────────────────────────────────────────────
function LossLessonEditor({ opp, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal]         = useState(opp.lessonLearned||"");

  const save = () => {
    onUpdate({ lessonLearned: val });
    setEditing(false);
  };

  return (
    <div style={{ background:C.surface, borderRadius:10, padding:"14px 16px", border:`1px solid ${C.border}` }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:editing?10:opp.lessonLearned?8:0 }}>
        <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase" }}>
          💡 Lesson Learned
        </div>
        {!editing && (
          <button onClick={()=>{ setVal(opp.lessonLearned||""); setEditing(true); }}
            style={{ fontSize:12, color:C.accent, background:"none", border:`1px solid ${C.accent}30`, borderRadius:6, padding:"3px 10px", cursor:"pointer", fontFamily:"inherit", fontWeight:600 }}>
            {opp.lessonLearned ? "수정" : "+ 작성"}
          </button>
        )}
      </div>

      {editing ? (
        <div>
          <textarea
            value={val}
            onChange={e=>setVal(e.target.value)}
            autoFocus
            placeholder={`이 딜에서 배운 점을 기록하세요.\n\n예:\n• 초기 기술미팅에서 더 구체적인 스펙 확인이 필요했음\n• 경쟁사 A의 가격이 15% 낮았음 → 원가 구조 재검토 필요\n• 의사결정권자를 더 일찍 파악했어야 함`}
            style={{
              width:"100%", minHeight:120, background:C.inputBg,
              border:`1.5px solid ${C.accent}`, borderRadius:8,
              padding:"12px 14px", color:C.text, fontSize:13,
              lineHeight:1.8, outline:"none", resize:"vertical",
              fontFamily:"inherit", boxSizing:"border-box",
            }}
          />
          <div style={{ display:"flex", justifyContent:"flex-end", gap:8, marginTop:8 }}>
            <Btn variant="ghost" size="sm" onClick={()=>setEditing(false)}>{"취소"}</Btn>
            <Btn size="sm" onClick={save}>{"저장"}</Btn>
          </div>
        </div>
      ) : opp.lessonLearned ? (
        <div style={{ fontSize:13, color:C.text, lineHeight:1.8, whiteSpace:"pre-wrap", wordBreak:"keep-all", overflowWrap:"break-word" }}>
          {opp.lessonLearned}
        </div>
      ) : (
        <div style={{ fontSize:12, color:C.textDim, fontStyle:"italic" }}>
          아직 작성된 내용이 없습니다
        </div>
      )}
    </div>
  );
}

// ── Opportunity Detail Page ───────────────────────────────────────────────────
function OppDetail({ opp, clients, onUpdate, onBack, actions, onUpdateActions, onArchive, isAdmin, onDelete, onNavigateToClient, backLabel="파이프라인" }) {
  const [subTab, setSubTab]   = useState("overview");
  const [actModal, setAM]     = useState(null);
  const [fileModal, setFM]    = useState(false);
  const [stageModal, setSM]   = useState(false);
  const [convertModal, setCvM] = useState(false);
  const [editing, setEdit]    = useState(false);
  const [editForm, setEF] = useState({ strategyNote:opp.strategyNote, competitors:opp.competitors, clientRequirements:opp.clientRequirements||"", businessUnit:opp.businessUnit||BUSINESS_UNITS[0].id, owner:opp.owner||"", oppType:opp.oppType||"일반수주" });
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleVal,     setTitleVal]     = useState(opp.name);
  const [editingStage, setES]           = useState(null);
  const [showTips,     setShowTips]     = useState({});

  const account   = clients.find(c=>c.id===opp.accountId)||{};
  const stageCfg  = STAGE_MAP[opp.stage]||{};
  const oppActions= actions.filter(a=>a.oppId===opp.id);
  const weighted  = Math.round(opp.value * opp.probability / 100);

  // prev state 기반 업데이트 — stale closure 방지
  const update = patch => onUpdate(prev => prev.map(o =>
    o.id === opp.id ? {...o, ...patch} : o
  ));

  // 항상 최신 state의 activities를 사용
  const saveAct = a => {
    onUpdate(prev => prev.map(o => {
      if (o.id !== opp.id) return o;
      const acts = o.activities || [];
      const ex   = acts.find(x => x.id === a.id);
      const next = ex ? acts.map(x=>x.id===a.id?a:x) : [...acts, a];
      return { ...o, activities: next.sort((a,b)=>b.date.localeCompare(a.date)) };
    }));
    setAM(null);
  };

  // 항상 최신 state의 stageHistory를 사용
  const handleStageMove = (newStage, prob, note, lossData) => {
    const entry = { id:uid(), stage:newStage, date:today(), note, by:opp.owner };
    onUpdate(prev => prev.map(o => {
      if (o.id !== opp.id) return o;
      const updated = { ...o, stage:newStage, probability:prob, stageHistory:[...(o.stageHistory||[]), entry] };
      // 손실 처리 시 lossData 저장
      if (newStage === "손실" && lossData) {
        updated.lossReason    = lossData.lossReason;
        updated.lossDetail    = lossData.lossDetail;
        updated.lessonLearned = lossData.lessonLearned;
        updated.lostAt        = today();
      }
      return updated;
    }));

    // 고객사등록 유형 딜의 단계 변경 시 AVL 자동 업데이트
    if (opp.oppType==="고객사등록" && opp.accountId) {
      if (newStage==="수주확정") {
        sbUpsert("clients_db", String(opp.accountId), {
          avlStatus:"등록완료", avlUpdatedAt:today(),
          avlCompletedAt:today(), avlOppId:opp.id, avlOppName:opp.name,
        });
      } else if (newStage==="견적검토/협상" || newStage==="재견적") {
        sbUpsert("clients_db", String(opp.accountId), { avlStatus:"심사중", avlUpdatedAt:today() });
      }
    }
    setSM(false);
  };

  // 항상 최신 state의 files를 사용
  const saveFile = f => {
    onUpdate(prev => prev.map(o =>
      o.id === opp.id ? {...o, files:[...(o.files||[]), f]} : o
    ));
    setFM(false);
  };

  const ACTIVE = stagesOf(opp).filter(s=>s.id!==lostStageOf(opp));
  const currentIdx = ACTIVE.findIndex(s=>s.id===opp.stage);

  const subTabs = [
    { id:"overview",  label:"개요" },
    { id:"strategy",  label:"단계별 전략" },
    { id:"stagelog", label:"단계 히스토리",   count:opp.stageHistory.length },
    { id:"activities",label:"활동 기록",     count:opp.activities.length   },
    { id:"files",     label:"파일",          count:opp.files.length        },
    { id:"actionsTab",label:"액션",          count:oppActions.filter(a=>!a.done).length },
    { id:"news",      label:"📰 뉴스" },
  ];

  return <div>
    {/* Breadcrumb */}
    <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:24 }}>
      <button onClick={onBack} style={{ background:"none", border:"none", color:C.textMuted, cursor:"pointer", fontSize:13, display:"flex", alignItems:"center", gap:6, padding:0, fontFamily:"inherit" }}>← {backLabel}</button>
      <span style={{ color:C.textDim }}>/</span>
      <span style={{ fontSize:13, color:C.text, fontWeight:600 }}>{opp.name}</span>
    </div>

    {/* Hero */}
    <div style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:16, padding:"26px 30px", marginBottom:24, boxShadow:"0 1px 4px rgba(0,0,0,.05)" }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:20 }}>
        <div>
          {/* 타이틀 인라인 편집 */}
          {editingTitle ? (
            <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:6 }}>
              <input
                value={titleVal}
                onChange={e=>setTitleVal(e.target.value)}
                onKeyDown={e=>{
                  if(e.key==="Enter"){ update({name:titleVal}); setEditingTitle(false); }
                  if(e.key==="Escape"){ setTitleVal(opp.name); setEditingTitle(false); }
                }}
                autoFocus
                style={{ fontSize:20, fontWeight:900, color:C.text, background:C.inputBg, border:`1.5px solid ${C.accent}`, borderRadius:8, padding:"6px 12px", outline:"none", fontFamily:"inherit", width:420, letterSpacing:"-.02em" }}
              />
              <button onClick={()=>{ update({name:titleVal}); setEditingTitle(false); }} style={{ padding:"6px 14px", background:C.accent, color:"#fff", border:"none", borderRadius:7, fontSize:12, fontWeight:700, cursor:"pointer" }}>저장</button>
              <button onClick={()=>{ setTitleVal(opp.name); setEditingTitle(false); }} style={{ padding:"6px 12px", background:"transparent", color:C.textMuted, border:`1px solid ${C.border}`, borderRadius:7, fontSize:12, cursor:"pointer" }}>취소</button>
            </div>
          ) : (
            <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:6 }}>
              <div style={{ fontSize:22, fontWeight:900, color:C.text, letterSpacing:"-.02em" }}>{opp.name}</div>
              <button onClick={()=>{ setTitleVal(opp.name); setEditingTitle(true); }} style={{ background:"none", border:"none", cursor:"pointer", color:C.textDim, fontSize:13, padding:"2px 4px", borderRadius:4 }} title="제목 수정">✏</button>
            </div>
          )}
          <div style={{ fontSize:13, color:C.textMuted, display:"flex", alignItems:"center", gap:6 }}>
            {/* 고객사 클릭 → 고객사 DB로 이동 */}
            {account.name && onNavigateToClient ? (
              <button onClick={()=>onNavigateToClient(account)} style={{ background:"none", border:"none", cursor:"pointer", padding:0, fontFamily:"inherit", fontSize:13, color:C.accent, fontWeight:600, textDecoration:"underline", textUnderlineOffset:2 }}>
                🏢 {account.name}
              </button>
            ) : (
              <span>{account.name}</span>
            )}
            <span>·</span>
            <span>{account.industry}</span>
            <span>·</span>
            <span>{opp.owner} 담당</span>
          </div>
        </div>
        <div style={{ display:"flex", gap:10, alignItems:"center", flexShrink:0 }}>
          {isDev(opp) && <Btn size="sm" onClick={()=>setCvM(true)}>영업기회로 전환 →</Btn>}
          {opp.stage!=="수주확정"&&opp.stage!=="손실"&&<Btn variant="ghost" size="sm" onClick={()=>setSM(true)}>단계 변경 →</Btn>}
          {opp.stage==="수주확정"&&<span style={{ fontSize:13, color:C.green, fontWeight:700 }}>🎉 수주확정</span>}
          {opp.stage==="손실"&&<span style={{ fontSize:13, color:C.red, fontWeight:700 }}>📌 손실</span>}
          {onArchive && <Btn variant="ghost" size="sm" style={{ color:C.textMuted }} onClick={()=>{ if(window.confirm(`"${opp.name}"을 아카이브 하시겠습니까?\n아카이브된 딜은 파이프라인 > 아카이브 탭에서 확인할 수 있습니다.`)) { onArchive(opp); onBack(); } }}>📦 아카이브</Btn>}
          {isAdmin && onDelete && (
            <Btn variant="danger" size="sm" onClick={()=>{ if(window.confirm(`⚠️ "${opp.name}"을 영구 삭제하시겠습니까?\n\n이 작업은 되돌릴 수 없습니다.`)) { onDelete(opp.id); onBack(); } }}>
              🗑 영구삭제
            </Btn>
          )}
        </div>
      </div>

      {/* Stage stepper */}
      <div style={{ marginBottom:20 }}>
        <div style={{ display:"flex", alignItems:"center", gap:0 }}>
          {ACTIVE.map((s,i)=>{
            const passed = currentIdx>i || opp.stage===wonStageOf(opp);
            const active = currentIdx===i && opp.stage!==lostStageOf(opp);
            const isLost = opp.stage===lostStageOf(opp);
            return <div key={s.id} style={{ display:"flex", alignItems:"center", flex:i<ACTIVE.length-1?1:"none" }}>
              <div style={{ display:"flex", flexDirection:"column", alignItems:"center", minWidth:60 }}>
                <div style={{ width:28, height:28, borderRadius:"50%", background:passed||active?(isLost&&!passed?C.textDim:s.color):"transparent", border:`2px solid ${passed||active?(isLost&&!passed?C.textDim:s.color):C.border}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:12, fontWeight:800, color:passed||active?"#fff":C.textDim, transition:"all .3s" }}>
                  {passed&&!active?"✓":i+1}
                </div>
                <div style={{ fontSize:12, color:active?s.color:passed?C.textMuted:C.textDim, marginTop:5, fontWeight:active?700:400, whiteSpace:"nowrap" }}>{s.label}</div>
              </div>
              {i<ACTIVE.length-1&&<div style={{ flex:1, height:2, background:passed?s.color:C.border, marginBottom:16, transition:"background .3s" }}/>}
            </div>;
          })}
        </div>
        {opp.stage==="손실"&&<div style={{ marginTop:8, fontSize:12, color:C.red, fontWeight:600 }}>⚠ 이 영업기회는 손실 처리되었습니다</div>}
        {opp.stage==="보류/중단"&&<div style={{ marginTop:8, fontSize:12, color:C.red, fontWeight:600 }}>⚠ 이 과제는 보류/중단 처리되었습니다</div>}
      </div>

      {/* KPI grid — 예상 금액/확률/계약일 인라인 수정 가능 */}
      {(()=>{
        return <KpiGrid opp={opp} stageCfg={stageCfg} weighted={weighted} onUpdate={update}/>;
      })()}

      {/* Next step banner */}
      {false&&<div style={{ display:"none" }}>
        <span></span>
        <span></span>
        <span>
        </span>
      </div>}
    </div>

    {/* Sub tabs */}
    <TabBar tabs={subTabs} active={subTab} onChange={setSubTab}/>

    {/* ── 개요 ── */}
    {subTab==="overview"&&<div>
      {/* 손실 딜 전용 배너 */}
      {opp.stage==="손실" && (
        <div style={{ background:C.redSoft, border:`1px solid ${C.red}30`, borderRadius:14, padding:"20px 24px", marginBottom:20 }}>
          <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:16 }}>
            <span style={{ fontSize:20 }}>📌</span>
            <div>
              <div style={{ fontSize:14, fontWeight:700, color:C.red }}>손실 처리된 딜</div>
              <div style={{ fontSize:12, color:C.textMuted }}>손실일: {opp.lostAt||"—"}</div>
            </div>
          </div>

          {/* 손실 사유 */}
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12, marginBottom:14 }}>
            <div style={{ background:C.surface, borderRadius:10, padding:"12px 16px", border:`1px solid ${C.border}` }}>
              <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:6 }}>손실 사유</div>
              {opp.lossReason ? (
                <span style={{ fontSize:13, fontWeight:700, color:C.red }}>{opp.lossReason}</span>
              ) : (
                <span style={{ fontSize:12, color:C.textDim }}>미입력</span>
              )}
            </div>
            <div style={{ background:C.surface, borderRadius:10, padding:"12px 16px", border:`1px solid ${C.border}` }}>
              <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:6 }}>상세 사유</div>
              <div style={{ fontSize:12, color:opp.lossDetail?C.text:C.textDim, lineHeight:1.6 }}>{opp.lossDetail||"미입력"}</div>
            </div>
          </div>

          {/* Lesson Learned */}
          <LossLessonEditor opp={opp} onUpdate={update}/>
        </div>
      )}
      {editing?<div>
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
          <div style={{ marginBottom:16 }}>
            <label style={{ display:"block", fontSize:12, color:C.textMuted, marginBottom:6, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase" }}>사업부</label>
            <select value={editForm.businessUnit} onChange={e=>setEF(p=>({...p,businessUnit:e.target.value}))} style={{ width:"100%", background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 14px", color:C.text, fontSize:14, outline:"none" }}>
              {BUSINESS_UNITS.map(b=><option key={b.id} value={b.id}>{b.id}</option>)}
            </select>
          </div>
          <OwnerSelect value={editForm.owner} onChange={v=>setEF(p=>({...p,owner:v}))}/>
        </div>

        {/* 영업기회 유형 — 관리자만 수정 가능 */}
        {isAdmin && !isDev(opp) && (
          <div style={{ marginBottom:16 }}>
            <label style={{ display:"block", fontSize:12, color:C.textMuted, marginBottom:8, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase" }}>
              영업기회 유형 <span style={{ fontSize:12, background:C.accentSoft, color:C.accent, padding:"1px 7px", borderRadius:8, marginLeft:4 }}>관리자</span>
            </label>
            <div style={{ display:"flex", gap:8 }}>
              {OPP_TYPES.map(t=>(
                <button key={t.id} type="button" onClick={()=>setEF(p=>({...p,oppType:t.id}))}
                  style={{ flex:1, padding:"9px 12px", borderRadius:8, border:`1.5px solid ${editForm.oppType===t.id?t.color:C.border}`, background:editForm.oppType===t.id?`${t.color}10`:"transparent", color:editForm.oppType===t.id?t.color:C.textMuted, fontSize:12, fontWeight:700, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", gap:6 }}>
                  <span>{t.icon}</span>{t.label}
                </button>
              ))}
            </div>
          </div>
        )}


        <Inp label="경쟁사" value={editForm.competitors} onChange={v=>setEF(p=>({...p,competitors:v}))}/>
        <Inp label="추진 전략" value={editForm.strategyNote} onChange={v=>setEF(p=>({...p,strategyNote:v}))} multiline/>
        <Inp label="고객 요구사항 / Spec" value={editForm.clientRequirements||""} onChange={v=>setEF(p=>({...p,clientRequirements:v}))} multiline placeholder="고객사의 기술 스펙, 납기 조건, 예산, 기타 요구사항을 상세히 기록하세요"/>
        {!isDev(opp) && <Inp label="경쟁사" value={editForm.competitors||""} onChange={v=>setEF(p=>({...p,competitors:v}))} placeholder="A사, B사"/>}
        <div style={{ display:"flex", gap:10 }}><Btn variant="ghost" onClick={()=>setEdit(false)}>{"취소"}</Btn><Btn onClick={()=>{update(editForm);setEdit(false);}}>{"저장"}</Btn></div>
      </div>:<div>
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12, marginBottom:16 }}>
          {(isDev(opp) ? [
            { label:"담당자",        val:opp.owner       },
          ] : [
            { label:"영업기회 유형", val:opp.oppType||"일반수주", isType:true },
            { label:"사업부",        val:opp.businessUnit, isBU:true },
            { label:"영업 소스",     val:opp.source      },
            { label:"담당자",        val:opp.owner       },
          ]).map(it=>{
            const tc  = it.isType ? OPP_TYPES.find(t=>t.id===it.val) : null;
            const buCfg = it.isBU  ? BUSINESS_UNITS.find(b=>b.id===it.val) : null;
            const color = tc?.color || buCfg?.color || C.textMuted;
            return <div key={it.label} style={{ background:tc||buCfg?`${color}10`:C.surface, border:`1px solid ${tc||buCfg?color+"40":C.border}`, borderRadius:10, padding:"12px 16px" }}>
              <div style={{ fontSize:12, color:tc||buCfg?color:C.textMuted, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:5 }}>{it.label}</div>
              <div style={{ fontSize:13, fontWeight:tc||buCfg?700:400, color:tc||buCfg?color:it.val?C.text:C.textDim, display:"flex", alignItems:"center", gap:4 }}>
                {tc&&<span>{tc.icon}</span>}{it.val||"—"}
              </div>
            </div>;
          })}
        </div>

        {/* 경쟁사 */}
        {opp.competitors && (
          <div style={{ background:C.redSoft, border:`1px solid ${C.red}20`, borderRadius:10, padding:"12px 16px", marginBottom:12 }}>
            <div style={{ fontSize:12, color:C.red, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:5 }}>⚔ 경쟁사</div>
            <div style={{ fontSize:13, color:C.text }}>{opp.competitors}</div>
          </div>
        )}

        {/* 의사결정 구조 — 개요에서 바로 편집 */}
        <div style={{ marginBottom:12 }}>
          <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:10 }}>🏛 의사결정 구조</div>
          <StakeholderEditor
            stakeholders={opp.stakeholders||[]}
            onChange={v=>update({ stakeholders:v })}
          />
        </div>

        {/* 고객 요구사항 / Spec */}
        <div style={{ background:`${C.yellow}0D`, border:`1px solid ${C.yellow}30`, borderRadius:10, padding:"16px 18px", marginBottom:12 }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:8 }}>
            <div style={{ fontSize:12, color:C.yellow, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase" }}>📋 고객 요구사항 / Spec</div>
          </div>
          {opp.clientRequirements ? (
            <div style={{ fontSize:13, color:C.text, lineHeight:1.8, whiteSpace:"pre-wrap" }}>{opp.clientRequirements}</div>
          ) : (
            <div style={{ fontSize:13, color:C.textDim, fontStyle:"italic" }}>아직 기록된 요구사항이 없습니다. 수정 버튼을 눌러 추가하세요.</div>
          )}
        </div>

        {/* 영업 전략 메모 */}
        <div style={{ background:C.accentSoft, border:`1px solid ${C.accentGlow}`, borderRadius:10, padding:"16px 18px", marginBottom:12 }}>
          <div style={{ fontSize:12, color:C.accent, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:8 }}>💡 추진 전략</div>
          <div style={{ fontSize:13, color:C.text, lineHeight:1.7 }}>{opp.strategyNote||"—"}</div>
        </div>

        <Btn variant="ghost" size="sm" onClick={()=>{setEF({strategyNote:opp.strategyNote,competitors:opp.competitors,clientRequirements:opp.clientRequirements||"",businessUnit:opp.businessUnit||BUSINESS_UNITS[0].id,owner:opp.owner||"",oppType:opp.oppType||"일반수주",stakeholders:opp.stakeholders||[]});setEdit(true);}}>✏ 수정</Btn>
      </div>}
    </div>}

    {/* ── 단계별 전략 ── */}
    {subTab==="strategy"&&<div>
      {/* 안내 배너 */}
      <div style={{ background:C.accentSoft, border:`1px solid ${C.accentGlow}`, borderRadius:10, padding:"12px 16px", marginBottom:20, display:"flex", alignItems:"center", gap:10 }}>
        <span style={{ fontSize:16 }}>💡</span>
        <div style={{ fontSize:13, color:C.accent, lineHeight:1.6 }}>
          각 단계별로 <strong>우리 팀만의 영업 전략</strong>을 직접 작성하세요. 처음 시작할 때는 <strong>추천 전략 보기</strong>를 참고하실 수 있습니다.
        </div>
      </div>

      <div style={{ display:"grid", gap:16 }}>
        {ACTIVE.map(s=>{
          const strat     = STAGE_STRATEGY[s.id];
          const isActive  = s.id === opp.stage;
          const histEntry = [...opp.stageHistory].reverse().find(h=>h.stage===s.id);
          const customStrat = (opp.stageStrategies||{})[s.id] || "";
          const isEditing   = editingStage === s.id;
          const tipsOpen    = showTips[s.id];

          return (
            <div key={s.id} style={{ background:isActive?`${s.color}08`:C.surface, border:`1.5px solid ${isActive?s.color:C.border}`, borderRadius:14, padding:"20px 22px", position:"relative" }}>

              {/* Stage header */}
              <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:16 }}>
                <div style={{ width:36, height:36, borderRadius:10, background:`${s.color}18`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, flexShrink:0 }}>
                  {strat?.icon}
                </div>
                <div style={{ flex:1 }}>
                  <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                    <span style={{ fontSize:15, fontWeight:800, color:isActive?s.color:C.text }}>{s.label}</span>
                    {isActive && <span style={{ fontSize:12, background:`${s.color}20`, color:s.color, padding:"2px 9px", borderRadius:10, fontWeight:700 }}>현재 단계</span>}
                  </div>
                  <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>목표 확률 {s.prob}% {histEntry?`· 진입: ${histEntry.date}`:""}</div>
                </div>
                <div style={{ display:"flex", gap:8, flexShrink:0 }}>
                  {/* 추천 전략 토글 */}
                  <button onClick={()=>setShowTips(p=>({...p,[s.id]:!p[s.id]}))} style={{ padding:"5px 12px", borderRadius:8, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:12, fontWeight:600, cursor:"pointer", fontFamily:"inherit" }}>
                    {tipsOpen ? "추천 접기 ▲" : "추천 전략 ▼"}
                  </button>
                  {/* 편집 버튼 */}
                  {!isEditing && (
                    <button onClick={()=>setES(s.id)} style={{ padding:"5px 12px", borderRadius:8, border:`1px solid ${isActive?s.color:C.border}`, background:isActive?`${s.color}10`:"transparent", color:isActive?s.color:C.textMuted, fontSize:12, fontWeight:600, cursor:"pointer", fontFamily:"inherit" }}>
                      ✏ {customStrat?"수정":"작성"}
                    </button>
                  )}
                </div>
              </div>

              {/* 추천 전략 (접을 수 있음) */}
              {tipsOpen && (
                <div style={{ background:C.surfaceUp, border:`1px solid ${C.border}`, borderRadius:10, padding:"14px 16px", marginBottom:14 }}>
                  <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:10 }}>📌 추천 전략 (참고용)</div>
                  <ul style={{ margin:0, padding:0, listStyle:"none", display:"grid", gap:6 }}>
                    {strat?.tips.map((tip,i)=>(
                      <li key={i} style={{ display:"flex", gap:8, fontSize:12, color:C.textMuted }}>
                        <span style={{ color:s.color, flexShrink:0, fontWeight:700 }}>›</span>
                        <span style={{ lineHeight:1.6 }}>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 담당자 작성 전략 */}
              {isEditing ? (
                <div>
                  <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase", marginBottom:8 }}>우리 팀 전략 작성</div>
                  <StrategyEditor
                    value={customStrat}
                    stageColor={s.color}
                    tips={strat?.tips||[]}
                    onSave={val=>{
                      update({ stageStrategies:{ ...(opp.stageStrategies||{}), [s.id]:val } });
                      setES(null);
                    }}
                    onCancel={()=>setES(null)}
                  />
                </div>
              ) : (
                <div>
                  {customStrat ? (
                    <div style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"14px 16px" }}>
                      <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:8 }}>✍ 우리 팀 전략</div>
                      <div style={{ fontSize:13, color:C.text, lineHeight:1.8, whiteSpace:"pre-wrap" }}>{customStrat}</div>
                    </div>
                  ) : (
                    <div style={{ border:`1.5px dashed ${C.border}`, borderRadius:10, padding:"20px", textAlign:"center" }}>
                      <div style={{ fontSize:13, color:C.textDim, marginBottom:8 }}>아직 작성된 전략이 없습니다</div>
                      <button onClick={()=>setES(s.id)} style={{ padding:"6px 16px", borderRadius:8, border:`1px solid ${s.color}`, background:`${s.color}10`, color:s.color, fontSize:12, fontWeight:600, cursor:"pointer" }}>
                        + 전략 작성하기
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>}

    {/* ── 단계 히스토리 ── */}
    {subTab==="stagelog"&&<div>
      <div style={{ marginBottom:20, display:"flex", justifyContent:"space-between", alignItems:"center" }}>
        <span style={{ fontSize:13, color:C.textMuted }}>{opp.stageHistory.length}번의 단계 변경</span>
      </div>
      {opp.stageHistory.length===0&&<div style={{ textAlign:"center", padding:"60px 0", color:C.textMuted }}>단계 변경 기록이 없습니다</div>}
      {[...opp.stageHistory].sort((a,b)=>a.date.localeCompare(b.date)).map((h,i,arr)=>{
        const s=STAGE_MAP[h.stage]||{};
        return <div key={h.id} style={{ display:"flex", gap:16 }}>
          <div style={{ display:"flex", flexDirection:"column", alignItems:"center", flexShrink:0, paddingTop:4 }}>
            <div style={{ width:14, height:14, borderRadius:"50%", background:s.color, border:`2px solid ${s.color}50`, flexShrink:0 }}/>
            {i<arr.length-1&&<div style={{ width:2, flex:1, background:C.border, minHeight:28, marginTop:4, borderRadius:1 }}/>}
          </div>
          <div style={{ flex:1, paddingBottom:20 }}>
            <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:8 }}>
              <StagePill stage={h.stage} size="md"/>
              <span style={{ fontSize:12, color:C.textMuted }}>{h.date}</span>
              <span style={{ fontSize:12, color:C.textDim }}>by {h.by}</span>
            </div>
            {h.note&&<div style={{ fontSize:13, color:C.text, lineHeight:1.6, background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 16px" }}>{h.note}</div>}
          </div>
        </div>;
      })}
    </div>}

    {/* ── 활동 기록 ── */}
    {subTab==="activities"&&<div>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20 }}>
        <span style={{ fontSize:13, color:C.textMuted }}>{opp.activities.length}건의 활동</span>
        <Btn onClick={()=>setAM("new")}>{"+ 활동 기록"}</Btn>
      </div>
      {opp.activities.length===0&&<div style={{ textAlign:"center", padding:"60px 0", color:C.textMuted }}>기록된 활동이 없습니다</div>}
      {[...opp.activities].sort((a,b)=>b.date.localeCompare(a.date)).map((a,i,arr)=><div key={a.id} style={{ display:"flex", gap:16 }}>
        <div style={{ display:"flex", flexDirection:"column", alignItems:"center", flexShrink:0, paddingTop:4 }}>
          <div style={{ width:12, height:12, borderRadius:"50%", background:C.accent, border:`2px solid ${C.accentGlow}` }}/>
          {i<arr.length-1&&<div style={{ width:2, flex:1, background:C.border, minHeight:24, marginTop:4, borderRadius:1 }}/>}
        </div>
        <div style={{ flex:1, paddingBottom:18 }}>
          <div style={{ display:"flex", justifyContent:"space-between", marginBottom:8 }}>
            <div style={{ display:"flex", gap:8, alignItems:"center" }}>
              <span style={{ fontSize:13, fontWeight:700, color:C.text }}>{a.date}</span>
              <span style={{ fontSize:12, background:C.surfaceUp, color:C.textMuted, padding:"3px 9px", borderRadius:6, fontWeight:700 }}>{a.type}</span>
              <span style={{ fontSize:12, color:C.textDim }}>by {a.by}</span>
            </div>
            <div style={{ display:"flex", gap:6 }}>
              <Btn size="sm" variant="ghost" onClick={()=>setAM(a)}>{"수정"}</Btn>
              <Btn size="sm" variant="danger" onClick={()=>{ if(window.confirm(`활동 기록 "${a.content?.slice(0,30)||a.type}"을 삭제하시겠습니까?`)) onUpdate(prev=>prev.map(o=>o.id===opp.id?{...o,activities:(o.activities||[]).filter(x=>x.id!==a.id)}:o)); }}>삭제</Btn>
            </div>
          </div>
          <div style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 16px" }}><ActivityBody a={a} size={14} showRequest={false}/></div>
          {a.clientRequest && (
            <div style={{ marginTop:8, background:C.yellowSoft, border:`1px solid ${C.yellow}30`, borderRadius:10, padding:"10px 16px" }}>
              <div style={{ fontSize:12, color:C.yellow, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:4 }}>💬 고객사 요청사항</div>
              <div style={{ fontSize:13, color:C.text, lineHeight:1.7, whiteSpace:"pre-wrap", wordBreak:"keep-all", overflowWrap:"break-word" }}>{a.clientRequest}</div>
            </div>
          )}
          {a.teamsFile && (
            <div style={{ marginTop:8, display:"flex", alignItems:"center", gap:10, padding:"9px 14px", background:C.accentSoft, border:`1px solid ${C.accent}30`, borderRadius:8 }}>
              <span style={{ fontSize:16 }}>📄</span>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:12, fontWeight:600, color:C.text, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{a.teamsFile.name}</div>
                <div style={{ fontSize:12, color:C.textMuted }}>{a.teamsFile.uploadPath || `Teams 외부활동보고서`} · {a.teamsFile.uploadedAt}</div>
              </div>
              <a href={a.teamsFile.url} target="_blank" rel="noopener noreferrer" download
                style={{ fontSize:12, color:"#fff", background:C.accent, textDecoration:"none", borderRadius:6, padding:"4px 12px", flexShrink:0, fontWeight:600 }}>
                다운로드
              </a>
            </div>
          )}
        </div>
      </div>)}
    </div>}

    {/* ── 파일 ── */}
    {subTab==="files"&&<div>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20 }}>
        <span style={{ fontSize:13, color:C.textMuted }}>{opp.files.length}개 파일</span>
        <Btn onClick={()=>setFM(true)}>+ 파일 추가</Btn>
      </div>
      {opp.files.length===0&&<div style={{ textAlign:"center", padding:"60px 0", color:C.textMuted }}>등록된 파일이 없습니다</div>}
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
        {opp.files.map(f=><div key={f.id} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:12, padding:"16px 18px", display:"flex", gap:12, alignItems:"center" }}>
          <div style={{ width:40, height:40, borderRadius:8, background:`${FILE_CLR[f.type]||C.textMuted}20`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:20, flexShrink:0 }}>{FILE_ICO[f.type]||"📁"}</div>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ fontSize:13, fontWeight:700, color:C.text, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{f.name}</div>
            <div style={{ fontSize:12, color:C.textMuted, marginTop:3 }}>{f.type} · {f.date}</div>
          </div>
          <a href={f.url} target="_blank" rel="noopener noreferrer" style={{ fontSize:12, color:C.accent, textDecoration:"none", padding:"4px 10px", border:`1px solid ${C.accentGlow}`, borderRadius:6 }}>열기 ↗</a>
          <Btn size="sm" variant="danger" onClick={()=>{ if(window.confirm(`파일 "${f.name}"을 삭제하시겠습니까?`)) update({files:opp.files.filter(x=>x.id!==f.id)}); }}>삭제</Btn>
        </div>)}
      </div>
    </div>}

    {/* ── 액션 ── */}
    {subTab==="actionsTab"&&<div>
      {/* 헤더 */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16, paddingBottom:14, borderBottom:`1px solid ${C.border}` }}>
        <div>
          <div style={{ fontSize:15, fontWeight:700, color:C.text }}>액션 관리</div>
          <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>
            진행 중 {oppActions.filter(a=>!a.done).length}건 · 완료 {oppActions.filter(a=>a.done).length}건
          </div>
        </div>
        <Btn onClick={()=>setAM("addAction")}>+ 액션 추가</Btn>
      </div>

      {/* 빈 상태 */}
      {oppActions.length===0 && (
        <div style={{ textAlign:"center", padding:"48px 0" }}>
          <div style={{ fontSize:36, marginBottom:12 }}>📋</div>
          <div style={{ fontSize:15, fontWeight:700, color:C.text, marginBottom:6 }}>등록된 액션이 없습니다</div>
          <div style={{ fontSize:13, color:C.textMuted, marginBottom:20 }}>이 영업기회에 필요한 할 일을 추가해보세요</div>
          <Btn onClick={()=>setAM("addAction")}>+ 첫 액션 추가</Btn>
        </div>
      )}

      {/* 액션 목록 */}
      <div style={{ display:"grid", gap:8 }}>
        {oppActions.sort((a,b)=>a.done===b.done?0:a.done?1:-1).map(a=>{
          const ov=!a.done&&isLate(a.dueDate);
          return <div key={a.id} style={{ display:"flex", alignItems:"center", gap:14, background:C.surface, border:`1px solid ${ov?C.red+"40":a.done?C.border:C.border}`, borderRadius:10, padding:"13px 18px", opacity:a.done?.6:1, transition:"opacity .2s" }}>
            {/* 완료 체크박스 */}
            <button onClick={()=>onUpdateActions(prev=>prev.map(x=>x.id===a.id?{...x,done:!x.done}:x))}
              style={{ width:22, height:22, borderRadius:6, border:`2px solid ${a.done?C.green:ov?C.red:C.border}`, background:a.done?C.green:"transparent", cursor:"pointer", flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontSize:12, transition:"all .15s" }}>
              {a.done?"✓":""}
            </button>
            {/* 내용 */}
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontSize:13, fontWeight:600, color:a.done?C.textMuted:C.text, textDecoration:a.done?"line-through":"none" }}>{a.title}</div>
              <div style={{ fontSize:12, color:C.textMuted, marginTop:2, display:"flex", gap:8, flexWrap:"wrap" }}>
                {a.owner && <span>👤 {a.owner}</span>}
                {a.dueDate && <span style={{ color:ov?C.red:C.textDim }}>📅 {ov?"⚠ ":""}{a.dueDate}</span>}
                {a.note && <span style={{ color:C.textDim }}>· {a.note.slice(0,30)}{a.note.length>30?"…":""}</span>}
              </div>
            </div>
            {/* 우선순위 */}
            <span style={{ fontSize:12, background:`${PRI_CFG[a.priority]}20`, color:PRI_CFG[a.priority], padding:"2px 9px", borderRadius:6, fontWeight:700, flexShrink:0 }}>{a.priority}</span>
            {/* 버튼 */}
            <div style={{ display:"flex", gap:6 }}>
              <Btn size="sm" variant="ghost" onClick={()=>setAM({...a, _editAction:true})}>수정</Btn>
              <Btn size="sm" variant="danger" onClick={()=>{ if(window.confirm(`액션 "${a.title}"을 삭제하시겠습니까?`)) onUpdateActions(prev=>prev.filter(x=>x.id!==a.id)); }}>삭제</Btn>
            </div>
          </div>;
        })}
      </div>
    </div>}

    {subTab==="news" && (
      <ClientNewsMonitor
        client={account}
        industry={account.industry}
      />
    )}

    {actModal&&actModal!=="addAction"&&!actModal._editAction&&<ActivityModal act={actModal==="new"?null:actModal} onSave={saveAct} onClose={()=>setAM(null)} dev={isDev(opp)}/>}
    {(actModal==="addAction"||actModal?._editAction)&&<ActionForm
      action={actModal._editAction ? actModal : null}
      defaultOppId={opp.id}
      clients={clients}
      opps={[opp]}
      onClose={()=>setAM(null)}
      onSave={data=>{
        onUpdateActions(prev => actModal._editAction
          ? prev.map(a=>a.id===data.id?{...data, oppId:opp.id, clientId:opp.accountId}:a)
          : [...prev, {...data, oppId:opp.id, clientId:opp.accountId}]
        );
        setAM(null);
      }}
    />}
    {fileModal&&<FileModal2 onSave={saveFile} onClose={()=>setFM(false)}/>}
    {stageModal&&<StageMoveModal opp={opp} onSave={handleStageMove} onClose={()=>setSM(false)}/>}
    {convertModal&&<ConvertToSalesModal opp={opp} onClose={()=>setCvM(false)} onApply={c=>{
      const t = today();
      const prob = STAGE_MAP[c.stage]?.prob ?? 10;
      onUpdate(prevList=>prevList.map(o=>{
        if (o.id !== opp.id) return o;
        const { track, devMoved, ...rest } = o;
        return { ...rest, businessUnit:c.businessUnit, oppType:c.oppType, stage:c.stage, value:c.value, probability:prob,
          devConverted:{ date:t, fromStage:o.stage },
          stageHistory:[...(o.stageHistory||[]), { id:uid(), stage:c.stage, date:t, note:`신사업 개발(${o.stage})에서 영업기회로 전환`, by:o.owner }] };
      }));
      setCvM(false);
    }}/>}
  </div>;
}

// ── Kanban Board ──────────────────────────────────────────────────────────────
function KanbanBoard({ opps, clients, onSelect, onUpdate, stages, lossStage="손실", dev=false }) {
  const [dragging, setDragging]     = useState(null);
  const [dragOver, setDragOver]     = useState(null);
  const [cardSize, setCardSize]     = useState("md"); // sm | md
  const [collapsed, setCollapsed]   = useState({});   // { stageId: true }

  const handleDrop = (targetStage) => {
    if (!dragging || dragging.stage === targetStage) { setDragging(null); setDragOver(null); return; }
    const newProb = STAGE_MAP[targetStage]?.prob || 0;
    const entry   = { id:uid(), stage:targetStage, date:today(), note:`칸반 보드에서 ${dragging.stage} → ${targetStage} 이동`, by:dragging.owner };
    onUpdate(prev=>prev.map(o=>o.id===dragging.id?{...o,stage:targetStage,probability:newProb,stageHistory:[...(o.stageHistory||[]),entry]}:o));
    setDragging(null); setDragOver(null);
  };

  const toggleCollapse = (stageId) => setCollapsed(p=>({...p,[stageId]:!p[stageId]}));

  const activeOpps = opps.filter(o=>o.stage!==lossStage);
  const lostOpps   = opps.filter(o=>o.stage===lossStage);
  const isSm       = cardSize === "sm";

  return <div>
    {/* Toolbar */}
    <div style={{ display:"flex", alignItems:"center", justifyContent:"flex-end", gap:8, marginBottom:12 }}>
      <span style={{ fontSize:12, color:C.textMuted, marginRight:4 }}>카드 크기</span>
      {[{id:"sm",label:"S"},{id:"md",label:"M"}].map(s=>(
        <button key={s.id} onClick={()=>setCardSize(s.id)} style={{ width:28, height:28, borderRadius:6, border:`1px solid ${cardSize===s.id?C.accent:C.border}`, background:cardSize===s.id?C.accentSoft:"transparent", color:cardSize===s.id?C.accent:C.textMuted, fontSize:12, fontWeight:700, cursor:"pointer" }}>{s.label}</button>
      ))}
      <div style={{ width:1, height:16, background:C.border, margin:"0 4px" }}/>
      <span style={{ fontSize:12, color:C.textMuted }}>드래그로 단계 변경</span>
    </div>

    {/* Board */}
    <div style={{ overflowX:"auto", paddingBottom:12 }}>
      <div style={{ display:"flex", gap:10, minWidth:"fit-content" }}>
        {(stages||ACTIVE_STAGES).map(stage=>{
          const stageOpps = activeOpps.filter(o=>o.stage===stage.id);
          const totalVal  = stageOpps.reduce((s,o)=>s+o.value,0);
          const isOver    = dragOver===stage.id;
          const isCol     = collapsed[stage.id];

          return <div key={stage.id}
            onDragOver={e=>{e.preventDefault();setDragOver(stage.id);}}
            onDragLeave={()=>setDragOver(null)}
            onDrop={()=>handleDrop(stage.id)}
            style={{ width:isCol?48:isSm?220:272, flexShrink:0, background:isOver?`${stage.color}06`:C.surfaceUp, border:`1.5px solid ${isOver?stage.color:C.border}`, borderRadius:12, display:"flex", flexDirection:"column", transition:"all .2s", maxHeight:720, minHeight:120 }}>

            {/* Column header */}
            <div style={{ padding:isCol?"10px 8px":"12px 14px 10px", flexShrink:0, borderBottom:`1px solid ${C.border}`, cursor:"pointer" }} role="button" tabIndex={0} onClick={()=>toggleCollapse(stage.id)}>
              {isCol ? (
                // Collapsed — vertical text
                <div style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:8 }}>
                  <div style={{ width:8, height:8, borderRadius:"50%", background:stage.color }}/>
                  <span style={{ fontSize:12, fontWeight:700, color:stage.color, writingMode:"vertical-rl", textOrientation:"mixed", letterSpacing:".05em" }}>{stage.label}</span>
                  <span style={{ fontSize:12, background:`${stage.color}20`, color:stage.color, borderRadius:10, padding:"2px 4px", fontWeight:800 }}>{stageOpps.length}</span>
                </div>
              ) : (
                <div>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:4 }}>
                    <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                      <span style={{ width:7, height:7, borderRadius:"50%", background:stage.color, display:"block", flexShrink:0 }}/>
                      <span style={{ fontSize:12, fontWeight:700, color:C.text }}>{stage.label}</span>
                      <span style={{ fontSize:12, background:`${stage.color}18`, color:stage.color, borderRadius:10, padding:"1px 6px", fontWeight:700 }}>{stageOpps.length}</span>
                    </div>
                    <button style={{ background:"none", border:"none", color:C.textDim, cursor:"pointer", fontSize:12, padding:0 }}>⟨</button>
                  </div>
                  <div style={{ display:"flex", justifyContent:"space-between" }}>
                    <span style={{ fontSize:12, fontWeight:700, color:stage.color }}>{dev?`참고 ${fmt(totalVal)}`:fmt(totalVal)}</span>
                    <span style={{ fontSize:12, color:C.textDim }}>{dev?"":`${stage.prob}%`}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Cards */}
            {!isCol && <div style={{ display:"grid", gap:isSm?6:8, padding:isSm?"8px":"10px", overflowY:"auto", flex:1, alignContent:"start" }}>
              {stageOpps.map(o=>{
                const acc  = clients.find(c=>c.id===o.accountId)||{};
                const late = isLate(o.nextStepDate);
                const bu   = BUSINESS_UNITS.find(b=>b.id===o.businessUnit);
                const tc   = o.oppType&&o.oppType!=="일반수주" ? OPP_TYPES.find(t=>t.id===o.oppType) : null;
                const isDragging = dragging?.id===o.id;

                if (isSm) {
                  // Small card — compact
                  return <div key={o.id} draggable onDragStart={()=>setDragging(o)} onDragEnd={()=>{setDragging(null);setDragOver(null);}} onClick={()=>onSelect(o)}
                    style={{ background:C.surface, border:`1px solid ${isDragging?stage.color:late?"#FCA5A530":C.border}`, borderRadius:8, padding:"9px 12px", cursor:"pointer", opacity:isDragging?.5:1, transition:"box-shadow .15s" }}>
                    <div style={{ fontSize:12, fontWeight:700, color:C.text, marginBottom:3, lineHeight:1.3, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{o.name}</div>
                    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                      <span style={{ fontSize:12, color:C.textMuted, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", maxWidth:"60%" }}>{acc.name}</span>
                      <span style={{ fontSize:12, fontWeight:800, color:stage.color, flexShrink:0 }}>{fmt(o.value)}</span>
                    </div>
                    {bu && <div style={{ marginTop:4 }}><span style={{ fontSize:9, background:`${buColor(bu.color)}15`, color:buColor(bu.color), padding:"1px 5px", borderRadius:5, fontWeight:700 }}>{bu.id}</span></div>}
                  </div>;
                }

                // Medium card — default
                return <div key={o.id} draggable onDragStart={()=>setDragging(o)} onDragEnd={()=>{setDragging(null);setDragOver(null);}} onClick={()=>onSelect(o)}
                  style={{ background:C.surface, border:`1px solid ${isDragging?stage.color:late?C.red+"30":C.border}`, borderRadius:10, padding:"12px 14px", cursor:"pointer", opacity:isDragging?.5:1, transition:"box-shadow .15s, border-color .15s", boxShadow:"0 1px 3px rgba(0,0,0,.06)" }}>
                  {/* Title */}
                  <div style={{ fontSize:13, fontWeight:700, color:C.text, marginBottom:5, lineHeight:1.35 }}>{o.name}</div>
                  {/* Badges */}
                  <div style={{ display:"flex", gap:4, flexWrap:"wrap", marginBottom:8 }}>
                    <span style={{ fontSize:12, color:C.textMuted }}>{acc.name}</span>
                    {bu && <span style={{ fontSize:12, background:`${buColor(bu.color)}15`, color:buColor(bu.color), padding:"1px 5px", borderRadius:5, fontWeight:700 }}>{bu.id}</span>}
                    {tc && <span style={{ fontSize:12, background:`${tc.color}12`, color:tc.color, padding:"1px 5px", borderRadius:5, fontWeight:700 }}>{tc.icon}</span>}
                  </div>
                  {/* Value + prob bar */}
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:6 }}>
                    <span style={{ fontSize:14, fontWeight:800, color:stage.color }}>{fmt(o.value)}</span>
                    {dev ? <span style={{ fontSize:12, color:C.textDim }}>참고</span> : <span style={{ fontSize:12, color:C.textMuted }}>{o.probability}%</span>}
                  </div>
                  {!dev && <div style={{ height:3, background:C.border, borderRadius:2, marginBottom:8, overflow:"hidden" }}>
                    <div style={{ width:`${o.probability}%`, height:"100%", background:stage.color, borderRadius:2 }}/>
                  </div>}
                  {/* Next step */}

                  <div style={{ fontSize:12, color:C.textDim, marginTop:5, display:"flex", justifyContent:"space-between" }}>
                    <span>{o.closeDate}</span>
                    <span>{o.owner}</span>
                  </div>
                </div>;
              })}
              {stageOpps.length===0 && (
                <div style={{ textAlign:"center", padding:"20px 0", color:C.textDim, fontSize:12, border:`1.5px dashed ${C.border}`, borderRadius:8, marginTop:4 }}>비어 있음</div>
              )}
            </div>}
          </div>;
        })}
      </div>
    </div>

    {/* Lost strip */}
    {lostOpps.length>0 && <div style={{ marginTop:16, background:C.surfaceUp, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 16px" }}>
      <div style={{ fontSize:12, color:C.red, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:10 }}>{dev?"보류/중단":"손실"} ({lostOpps.length})</div>
      <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
        {lostOpps.map(o=>{
          const acc=clients.find(c=>c.id===o.accountId)||{};
          return <div key={o.id} role="button" tabIndex={0} onClick={()=>onSelect(o)} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 12px", cursor:"pointer", opacity:.75 }}>
            <div style={{ fontSize:12, fontWeight:700, color:C.text }}>{o.name}</div>
            <div style={{ fontSize:12, color:C.textMuted, marginBottom:o.lossReason?4:0 }}>{acc.name} · {fmt(o.value)}</div>
            {o.lossReason && (
              <span style={{ fontSize:12, background:`${C.red}15`, color:C.red, padding:"1px 7px", borderRadius:6, fontWeight:700 }}>
                {o.lossReason}
              </span>
            )}
          </div>;
        })}
      </div>
    </div>}
  </div>;
}

// ── List View ─────────────────────────────────────────────────────────────────
function OppListView({ opps, clients, onSelect }) {
  return <div style={{ display:"grid", gap:8 }}>
    {opps.map(o=>{
      const acc=clients.find(c=>c.id===o.accountId)||{};
      const s=STAGE_MAP[o.stage]||{};
      const late=isLate(o.nextStepDate);
      return <Card key={o.id} onClick={()=>onSelect(o)} style={{ display:"grid", gridTemplateColumns:"2.5fr 1fr 1fr 1.2fr 1.4fr 1fr", alignItems:"center", gap:16, padding:"14px 20px" }}>
        <div>
          <div style={{ fontSize:14, fontWeight:700, color:C.text, marginBottom:2 }}>{o.name}</div>
          <div style={{ display:"flex", alignItems:"center", gap:6, flexWrap:"wrap" }}>
            <span style={{ fontSize:12, color:C.textMuted }}>{acc.name} · {o.owner}</span>
            {o.oppType&&o.oppType!=="일반수주"&&(()=>{
              const tc=OPP_TYPES.find(t=>t.id===o.oppType);
              return tc?<span style={{ fontSize:12, background:`${tc.color}12`, color:tc.color, padding:"1px 7px", borderRadius:6, fontWeight:700 }}>{tc.icon} {tc.label}</span>:null;
            })()}
          </div>
        </div>
        <StagePill stage={o.stage}/>
        <div>
          <div style={{ fontSize:16, fontWeight:800, color:s.color }}>{fmt(o.value)}</div>
          <div style={{ fontSize:12, color:C.textMuted }}>가중 {fmt(Math.round(o.value*o.probability/100))}</div>
        </div>
        <ProbBar value={o.probability} stage={o.stage}/>
        <div>
          <div style={{ fontSize:12, color:late&&o.stage!=="수주확정"?C.red:C.textMuted, fontWeight:late&&o.stage!=="수주확정"?700:400 }}>
—
          </div>
          <div style={{ fontSize:12, color:C.textDim }}>{o.nextStepDate}</div>
        </div>
        <div style={{ fontSize:12, color:C.textMuted }}>{o.closeDate||"—"}</div>
      </Card>;
    })}
    {opps.length===0&&<div style={{ textAlign:"center", padding:"60px 0", color:C.textMuted }}>영업기회가 없습니다</div>}
  </div>;
}

// ── 신사업 개발 → 영업기회 전환 ───────────────────────────────────────────────
function ConvertToSalesModal({ opp, onApply, onClose }) {
  const prev = opp.devMoved || {};
  const [bu, setBu]       = useState(prev.businessUnit || BUSINESS_UNITS.find(b=>b.id==="신사업")?.id || BUSINESS_UNITS[0].id);
  const [type, setType]   = useState(prev.oppType || "일반수주");
  const [stage, setStage] = useState("리드");
  const [value, setValue] = useState(opp.value ? String(opp.value) : "");
  const initStages = STAGES.filter(s=>s.id!=="수주확정"&&s.id!=="손실");
  return (
    <Modal title="영업기회로 전환" onClose={onClose}>
      <div style={{ fontSize:13, color:C.textMuted, marginBottom:16, lineHeight:1.6 }}>
        <b style={{ color:C.text }}>{opp.name}</b>을(를) 수주 영업 파이프라인으로 옮깁니다. 전환 후에는 영업 합계와 주간 리포트의 수주 추진 현황에 포함됩니다. 활동기록·액션·파일·고객사 연결과 지금까지의 단계 히스토리는 그대로 유지됩니다.
      </div>
      <Sel label="사업부" value={bu} onChange={setBu} options={BUSINESS_UNITS.map(b=>b.id)}/>
      <Sel label="영업기회 유형" value={type} onChange={setType} options={OPP_TYPES.map(t=>t.id)}/>
      <Sel label="시작 영업 단계" value={stage} onChange={setStage} options={initStages.map(s=>s.id)}/>
      <Inp label="예상 금액 (원)" type="number" value={value} onChange={setValue} placeholder="참고 금액이 예상 금액으로 들어갑니다"/>
      <div style={{ display:"flex", gap:10, justifyContent:"flex-end" }}>
        <Btn variant="ghost" onClick={onClose}>취소</Btn>
        <Btn onClick={()=>onApply({ businessUnit:bu, oppType:type, stage, value:Number(value)||0 })}>영업기회로 전환</Btn>
      </div>
    </Modal>
  );
}

// ── 영업기회 → 신사업 개발 일괄 이동 (관리자) ─────────────────────────────────
const normName = (n) => String(n||"").normalize("NFC").replace(/[\u200B-\u200D\uFEFF\s]/g,"");
function MoveToDevModal({ opps, onApply, onClose }) {
  const owners = [...new Set(opps.map(o=>o.owner).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ko"));
  const PRESET = ["김현준","히가시히나타"];
  const [sel, setSel] = useState(() => owners.filter(o=>PRESET.includes(normName(o))));
  const cand = opps.filter(o=>sel.includes(o.owner));
  const terminal = (o) => o.stage==="수주확정" || o.stage==="손실";
  const [excluded, setExcluded] = useState([]);                 // 사용자가 체크 해제한 건
  const [inclTerminal, setInclTerminal] = useState([]);         // 수주확정/손실 중 포함하기로 한 건
  const picked = cand.filter(o => terminal(o) ? inclTerminal.includes(o.id) : !excluded.includes(o.id));
  const toggle = (o) => terminal(o)
    ? setInclTerminal(p=>p.includes(o.id)?p.filter(x=>x!==o.id):[...p,o.id])
    : setExcluded(p=>p.includes(o.id)?p.filter(x=>x!==o.id):[...p,o.id]);
  return (
    <Modal title="신사업 개발로 일괄 이동" onClose={onClose} width={640}>
      <div style={{ fontSize:13, color:C.textMuted, marginBottom:14, lineHeight:1.6 }}>
        선택한 담당자의 영업기회를 <b style={{ color:C.text }}>신사업 개발 · 사전검토</b> 단계로 옮깁니다. 금액은 참고 금액으로 유지되고, 활동기록·액션·파일·고객사 연결은 그대로입니다. 이동 전 단계·사업부·유형은 과제 정보에 기록됩니다.
      </div>
      <div style={{ fontSize:12, fontWeight:700, color:C.textMuted, marginBottom:6 }}>담당자</div>
      <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginBottom:16 }}>
        {owners.map(o=>{ const on=sel.includes(o); return (
          <button key={o} aria-pressed={on} onClick={()=>setSel(p=>on?p.filter(x=>x!==o):[...p,o])} style={{ padding:"6px 14px", borderRadius:20, cursor:"pointer", fontFamily:"inherit", fontSize:13, fontWeight:600, border:`1px solid ${on?C.accent:C.border}`, background:on?C.accentSoft:"transparent", color:on?C.accent:C.textMuted }}>{o}</button>
        ); })}
      </div>
      <div style={{ fontSize:12, fontWeight:700, color:C.textMuted, marginBottom:6 }}>이동 대상 {picked.length}건 <span style={{ fontWeight:400 }}>(수주확정·손실 건은 기본 제외 — 필요하면 체크)</span></div>
      <div style={{ maxHeight:300, overflowY:"auto", border:`1px solid ${C.border}`, borderRadius:10, marginBottom:16 }}>
        {cand.length===0 && <div style={{ padding:24, textAlign:"center", color:C.textMuted, fontSize:13 }}>선택한 담당자의 영업기회가 없습니다</div>}
        {cand.map(o=>{ const on=picked.some(x=>x.id===o.id); return (
          <label key={o.id} style={{ display:"flex", alignItems:"center", gap:10, padding:"10px 14px", borderBottom:`1px solid ${C.border}`, cursor:"pointer", background:on?C.accentSoft:"transparent" }}>
            <input type="checkbox" checked={on} onChange={()=>toggle(o)}/>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontSize:14, fontWeight:600, color:C.text }}>{o.name}</div>
              <div style={{ fontSize:12, color:C.textMuted }}>{o.owner} · {o.stage}{o.value>0?` · ${fmt(o.value)}`:""}</div>
            </div>
          </label>
        ); })}
      </div>
      <div style={{ display:"flex", gap:10, justifyContent:"flex-end" }}>
        <Btn variant="ghost" onClick={onClose}>취소</Btn>
        <Btn style={{ opacity:picked.length===0?.4:1 }} onClick={()=>{ if (picked.length>0) onApply(picked.map(o=>o.id)); }}>{`${picked.length}건 신사업 개발로 이동`}</Btn>
      </div>
    </Modal>
  );
}

// ── 신사업 개발 (사업 검토 과제 진행관리) ─────────────────────────────────────
function lastEventDate(o) {
  const ds = [...(o.activities||[]).map(a=>a.date), ...(o.stageHistory||[]).map(h=>h.date)].filter(Boolean).sort();
  return ds.length ? ds[ds.length-1] : null;
}
function daysSinceDate(d) {
  if (!d) return null;
  return Math.floor((new Date(today()) - new Date(d)) / 86400000);
}

function DevListView({ opps, clients, onSelect }) {
  return <div style={{ display:"grid", gap:8 }}>
    {opps.map(o=>{
      const acc = clients.find(c=>c.id===o.accountId)||{};
      const last = lastEventDate(o); const ds = daysSinceDate(last);
      const stale = ds!=null && ds>=14 && o.stage!=="사업화결정" && o.stage!=="보류/중단";
      return <Card key={o.id} onClick={()=>onSelect(o)} style={{ display:"grid", gridTemplateColumns:"2.6fr 1.4fr 1fr 1.4fr 1fr", alignItems:"center", gap:16, padding:"14px 18px" }}>
        <div>
          <div style={{ fontSize:14, fontWeight:700, color:C.text, marginBottom:2 }}>{o.name}</div>
          <div style={{ fontSize:12, color:C.textMuted }}>{acc.name||"—"} · {o.owner||"담당자 미지정"}</div>
        </div>
        <StagePill stage={o.stage}/>
        <div style={{ fontSize:13, color:C.textMuted }}>{o.value>0?`참고 ${fmt(o.value)}`:"—"}</div>
        <div style={{ fontSize:12, color:stale?C.red:C.textMuted, fontWeight:stale?700:400 }}>
          {last ? `최근 ${last}${ds!=null?` (${ds}일 전)`:""}` : "기록 없음"}
        </div>
        <div style={{ fontSize:12, color:C.textMuted }}>{o.closeDate?`목표 ${o.closeDate}`:"—"}</div>
      </Card>;
    })}
    {opps.length===0&&<div style={{ textAlign:"center", padding:"60px 0", color:C.textMuted }}>해당하는 과제가 없습니다</div>}
  </div>;
}

function DevPipeline({ opps, onUpdateOpps, clients, actions, onUpdateActions, selectedId, onSelectOpp, archived, onArchive, onRestore, isAdmin, onNavigateToClient }) {
  const [sub, setSub]               = useState("board");
  const [view, setView]             = useState("kanban");
  const [stageFilter, setStageF]    = useState("진행");
  const [ownerFilter, setOwner]     = useState("전체");
  const [addModal, setAddModal]     = useState(false);
  const selected = selectedId ? (opps.find(o=>o.id===selectedId) || (archived||[]).find(o=>o.id===selectedId) || null) : null;
  const setSelected = (o) => onSelectOpp(o || null);

  if (selected) return <OppDetail opp={opps.find(o=>o.id===selected.id)||selected} clients={clients} onUpdate={onUpdateOpps} onBack={()=>setSelected(null)} backLabel="신사업 개발" actions={actions} onUpdateActions={onUpdateActions} onArchive={onArchive} isAdmin={isAdmin} onDelete={id=>{ onUpdateOpps(prev=>prev.filter(o=>o.id!==id)); sbDelete("opps", id); }} onNavigateToClient={onNavigateToClient}/>;

  const isOpen   = (o) => o.stage!=="사업화결정" && o.stage!=="보류/중단";
  const openList = opps.filter(isOpen);
  const doneList = opps.filter(o=>o.stage==="사업화결정");
  const holdList = opps.filter(o=>o.stage==="보류/중단");
  const staleList= openList.filter(o=>{ const d=daysSinceDate(lastEventDate(o)); return d!=null && d>=14; });
  const refTotal = openList.reduce((s,o)=>s+(o.value||0),0);
  const owners   = ["전체", ...new Set(opps.map(o=>o.owner).filter(Boolean))];
  const filtered = opps
    .filter(o=>stageFilter==="진행"?isOpen(o):stageFilter==="완료"?o.stage==="사업화결정":stageFilter==="보류/중단"?o.stage==="보류/중단":true)
    .filter(o=>ownerFilter==="전체"||o.owner===ownerFilter);
  const seg = (items, val, set) => <div style={{ display:"flex", background:C.surfaceUp, borderRadius:8, border:`1px solid ${C.border}`, overflow:"hidden" }}>
    {items.map(it=><button key={it.v} onClick={()=>set(it.v)} style={{ padding:"7px 14px", background:val===it.v?C.accent:"transparent", color:val===it.v?C.btnText:C.textMuted, border:"none", cursor:"pointer", fontSize:13, fontWeight:600, fontFamily:"inherit", whiteSpace:"nowrap" }}>{it.l}</button>)}
  </div>;

  return <div>
    <div style={{ display:"flex", alignItems:"center", gap:0, marginBottom:20, borderBottom:`1px solid ${C.border}` }}>
      {[{id:"board",label:"과제 보드"},{id:"archive",label:`아카이브 (${(archived||[]).length})`}].map(t=>(
        <button key={t.id} onClick={()=>setSub(t.id)} style={{ padding:"10px 22px", background:"none", border:"none", cursor:"pointer", fontFamily:"inherit", borderBottom:`2px solid ${sub===t.id?C.accent:"transparent"}`, marginBottom:-1, color:sub===t.id?C.accent:C.textMuted, fontWeight:sub===t.id?700:500, fontSize:14 }}>{t.label}</button>
      ))}
    </div>

    {sub==="board" && <div>
      <div style={{ marginBottom:14 }}>
        <div style={{ fontSize:20, fontWeight:800, color:C.text }}>신사업 개발</div>
        <div style={{ fontSize:13, color:C.textMuted, marginTop:2 }}>사업 검토 과제의 진행 관리 · 금액은 참고용이며 영업 파이프라인 합계에는 포함되지 않습니다</div>
      </div>

      <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:12, marginBottom:12 }}>
        {[
          { l:"진행 중 과제", v:`${openList.length}건`, sub:refTotal>0?`참고 금액 ${fmt(refTotal)}`:"참고 금액 없음", c:C.accent },
          { l:"사업화 결정", v:`${doneList.length}건`, sub:"완료", c:C.green },
          { l:"보류/중단", v:`${holdList.length}건`, sub:"재검토 대상", c:C.textMuted },
          { l:"2주 이상 무활동", v:`${staleList.length}건`, sub:"진행 중 과제 기준", c:staleList.length>0?C.red:C.textMuted },
        ].map(k=>(
          <div key={k.l} style={{ background:C.surface, border:`1px solid ${C.border}`, borderLeft:`3px solid ${k.c}`, borderRadius:12, padding:"12px 18px" }}>
            <div style={{ fontSize:13, color:C.textMuted, fontWeight:600, marginBottom:4 }}>{k.l}</div>
            <div style={{ fontSize:22, fontWeight:800, color:C.text, letterSpacing:"-.02em" }}>{k.v}</div>
            <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>{k.sub}</div>
          </div>
        ))}
      </div>

      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:12, flexWrap:"wrap", margin:"16px 0" }}>
        <div style={{ display:"flex", gap:12, alignItems:"center", flexWrap:"wrap" }}>
          {seg([{v:"진행",l:"진행 중"},{v:"완료",l:"사업화 결정"},{v:"보류/중단",l:"보류/중단"},{v:"전체",l:"전체"}], stageFilter, setStageF)}
          <FilterSelect label="담당자" value={ownerFilter} onChange={setOwner} options={owners.map(o=>({ value:o, label:o }))}/>
        </div>
        <div style={{ display:"flex", gap:8, flexShrink:0 }}>
          {seg([{v:"kanban",l:"칸반"},{v:"list",l:"리스트"}], view, setView)}
          <Btn onClick={()=>setAddModal(true)} style={{ whiteSpace:"nowrap" }}>{"+ 과제 추가"}</Btn>
        </div>
      </div>

      {view==="kanban"
        ? <KanbanBoard opps={filtered} clients={clients} onSelect={setSelected} onUpdate={onUpdateOpps} stages={DEV_STAGES.filter(s=>s.id!=="보류/중단")} lossStage="보류/중단" dev/>
        : <DevListView opps={filtered} clients={clients} onSelect={setSelected}/>}

      {addModal && <OppFormModal track="dev" clients={clients} onClose={()=>setAddModal(false)} onSave={data=>{ onUpdateOpps(prev=>[...prev,data]); setAddModal(false); }}/>}
    </div>}

    {sub==="archive" && <div style={{ display:"grid", gap:8 }}>
      {(archived||[]).length===0 && <div style={{ textAlign:"center", padding:"60px 0", color:C.textMuted }}>아카이브된 과제가 없습니다</div>}
      {(archived||[]).map(o=>(
        <Card key={o.id} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"14px 18px" }}>
          <div>
            <div style={{ fontSize:14, fontWeight:700, color:C.text }}>{o.name}</div>
            <div style={{ fontSize:12, color:C.textMuted }}>{o.owner||"—"} · {o.stage}</div>
          </div>
          <Btn size="sm" variant="ghost" onClick={()=>{ if(window.confirm(`"${o.name}"을 신사업 개발로 복원하시겠습니까?`)) onRestore(o); }}>복원</Btn>
        </Card>
      ))}
    </div>}
  </div>;
}

// ── Pipeline Main ─────────────────────────────────────────────────────────────
function FilterSelect({ label, value, onChange, options }) {
  const active = value !== "전체";
  return <label style={{ display:"flex", alignItems:"center", gap:6, fontSize:13, color:C.textMuted, fontWeight:600 }}>
    {label}
    <select value={value} onChange={e=>onChange(e.target.value)} style={{ padding:"6px 10px", borderRadius:8, border:`1px solid ${active?C.accent:C.border}`, background:active?C.accentSoft:C.inputBg, color:active?C.accent:C.text, fontSize:13, fontWeight:600, fontFamily:"inherit", cursor:"pointer" }}>
      {options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  </label>;
}

function Pipeline({ opps, onUpdateOpps, clients, actions, onUpdateActions, selectedId, onSelectOpp, meetings, onUpdateMeetings, archived, onArchive, onRestore, isAdmin, onNavigateToClient }) {
  const [pipeTab, setPipeTab]   = useState("pipeline");
  const [moveModal, setMoveModal] = useState(false);
  const [view, setView]         = useState("kanban");
  const selected = selectedId ? ((opps||[]).find(o=>o.id===selectedId) || (archived||[]).find(o=>o.id===selectedId) || null) : null;
  const setSelected = (o) => onSelectOpp(o || null);
  const [addModal, setAddModal] = useState(false);
  const [ownerFilter,  setOwner] = useState("전체");
  const [stageFilter,  setStage] = useState("활성");
  const [buFilter,     setBU]      = useState("전체"); // 사업부 필터
  const [typeFilter,   setTypeFil] = useState("전체"); // 영업기회 유형 필터
  const [archSearch,   setAS]    = useState("");

  if (selected) return <OppDetail opp={opps.find(o=>o.id===selected.id)||selected} clients={clients} onUpdate={onUpdateOpps} onBack={()=>setSelected(null)} actions={actions} onUpdateActions={onUpdateActions} onArchive={onArchive} isAdmin={isAdmin} onDelete={id=>{ onUpdateOpps(prev=>prev.filter(o=>o.id!==id)); sbDelete("opps", id); }} onNavigateToClient={onNavigateToClient}/>;

  const owners    = ["전체",...new Set(opps.map(o=>o.owner).filter(Boolean))];
  const activeOpps = opps.filter(o=>stageFilter==="활성"?o.stage!=="수주확정"&&o.stage!=="손실":stageFilter==="수주확정"?o.stage==="수주확정":stageFilter==="손실"?o.stage==="손실":true);
  const filtered  = activeOpps
    .filter(o=>ownerFilter==="전체"||o.owner===ownerFilter)
    .filter(o=>buFilter==="전체"||o.businessUnit===buFilter)
    .filter(o=>typeFilter==="전체"||o.oppType===typeFilter);

  const allActive  = opps.filter(o=>o.stage!=="수주확정"&&o.stage!=="손실");
  const totalPipe  = allActive.reduce((s,o)=>s+o.value,0);
  const weighted   = allActive.reduce((s,o)=>s+Math.round(o.value*o.probability/100),0);
  const wonTotal   = opps.filter(o=>o.stage==="수주확정").reduce((s,o)=>s+o.value,0);
  const wonCount   = opps.filter(o=>o.stage==="수주확정").length;
  const closedCount= opps.filter(o=>o.stage==="수주확정"||o.stage==="손실").length;
  const winRate    = closedCount>0?Math.round(wonCount/closedCount*100):0;

  return <div>
    {/* ── Pipeline sub-tab bar ── */}
    <div style={{ display:"flex", alignItems:"center", gap:0, marginBottom:24, borderBottom:`1px solid ${C.border}` }}>
      {[
        { id:"pipeline", label:"영업기회 보드" },
        { id:"meetings", label:`회의록 (${meetings?.length||0})` },
        { id:"archive",  label:`아카이브 (${archived?.length||0})` },
      ].map(t => (
        <button key={t.id} onClick={()=>setPipeTab(t.id)} style={{
          padding:"10px 22px", background:"none", border:"none", cursor:"pointer", fontFamily:"inherit",
          borderBottom:`2px solid ${pipeTab===t.id?C.accent:"transparent"}`, marginBottom:-1,
          color:pipeTab===t.id?C.accent:C.textMuted, fontWeight:pipeTab===t.id?700:500, fontSize:14,
        }}>{t.label}</button>
      ))}
    </div>

    {/* ── 영업기회 보드 ── */}
    {pipeTab==="pipeline" && <div>

      {/* Metrics row — Chartio 스타일 */}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:12, marginBottom:12 }}>
        {[
          { label:"활성 파이프라인", val:fmt(totalPipe),  sub:`${allActive.length}개 딜`, color:C.accent, icon:"◈" },
          { label:"가중 예상 매출",  val:fmt(weighted),   sub:"성공 확률 반영",            color:C.purple, icon:"◉" },
          { label:"누적 수주확정",   val:fmt(wonTotal),   sub:`${wonCount}건 완료`,        color:C.green,  icon:"◎" },
          { label:"승률",            val:`${winRate}%`,   sub:`${closedCount}건 마감 기준`,color:winRate>=50?C.green:C.yellow, icon:"▦" },
        ].map(m=>(
          <div key={m.label} style={{
            background:C.surface, border:`1px solid ${C.border}`, borderRadius:12,
            padding:"12px 18px", transition:"background .3s",
            borderLeft:`3px solid ${m.color}`,
          }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:4 }}>
              <div style={{ fontSize:13, fontWeight:600, color:C.textMuted }}>{m.label}</div>
              <span style={{ fontSize:13, color:m.color, opacity:.6 }}>{m.icon}</span>
            </div>
            <div style={{ fontSize:20, fontWeight:800, color:C.text, letterSpacing:"-.02em", marginBottom:3 }}>{m.val}</div>
            <div style={{ fontSize:12, color:C.textMuted, display:"flex", alignItems:"center", gap:5 }}>
              <span style={{ width:5, height:5, borderRadius:"50%", background:m.color }}/>
              {m.sub}
            </div>
          </div>
        ))}
      </div>

      {/* 사업부 — 한 줄 요약 (클릭하면 필터) */}
      <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginBottom:12 }}>
        {BUSINESS_UNITS.map(bu=>{
          const buOpps    = opps.filter(o=>o.businessUnit===bu.id&&o.stage!=="손실");
          const buActive  = buOpps.filter(o=>o.stage!=="수주확정");
          const buWon     = buOpps.filter(o=>o.stage==="수주확정");
          const buPipe    = buActive.reduce((s,o)=>s+o.value,0);
          const buWonVal  = buWon.reduce((s,o)=>s+o.value,0);
          const isSelected = buFilter===bu.id;
          return (
            <button key={bu.id} onClick={()=>setBU(isSelected?"전체":bu.id)} aria-pressed={isSelected}
              style={{ display:"flex", alignItems:"center", gap:10, padding:"8px 14px", borderRadius:10, cursor:"pointer", fontFamily:"inherit", whiteSpace:"nowrap",
                background:isSelected?`${buColor(bu.color)}14`:C.surfaceUp, border:`1.5px solid ${isSelected?buColor(bu.color):C.border}`, transition:"all .15s" }}>
              <span style={{ width:8, height:8, borderRadius:"50%", background:buColor(bu.color), flexShrink:0 }}/>
              <span style={{ fontSize:13, fontWeight:700, color:C.text }}>{bu.id}</span>
              <span style={{ fontSize:13, fontWeight:800, color:buColor(bu.color) }}>{buPipe>0?fmt(buPipe):"–"}</span>
              <span style={{ fontSize:12, color:C.textMuted }}>{buActive.length}건</span>
              {buWon.length>0 && <span style={{ fontSize:12, fontWeight:700, color:C.green }}>수주 {fmt(buWonVal)}</span>}
            </button>
          );
        })}
      </div>

      {/* 필터·보기 — 한 줄 */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:12, flexWrap:"wrap", marginBottom:16 }}>
        <div style={{ display:"flex", gap:12, alignItems:"center", flexWrap:"wrap" }}>
          <div style={{ display:"flex", background:C.surfaceUp, borderRadius:8, border:`1px solid ${C.border}`, overflow:"hidden" }}>
            {[{label:"활성",val:"활성"},{label:"수주확정",val:"수주확정"},{label:"손실",val:"손실"},{label:"전체",val:"전체"}].map(f=>
              <button key={f.val} onClick={()=>setStage(f.val)} style={{ padding:"7px 14px", background:stageFilter===f.val?C.accent:"transparent", color:stageFilter===f.val?C.btnText:C.textMuted, border:"none", cursor:"pointer", fontSize:13, fontWeight:600, fontFamily:"inherit", whiteSpace:"nowrap" }}>{f.label}</button>)}
          </div>
          <FilterSelect label="유형" value={typeFilter} onChange={setTypeFil}
            options={["전체", ...OPP_TYPES.map(t=>t.id)].map(t=>{ const tc=OPP_TYPES.find(x=>x.id===t); return { value:t, label:tc?`${tc.icon} ${t}`:t }; })}/>
          <FilterSelect label="담당자" value={ownerFilter} onChange={setOwner} options={owners.map(o=>({ value:o, label:o }))}/>
          {buFilter!=="전체" && <button onClick={()=>setBU("전체")} style={{ padding:"6px 12px", borderRadius:20, border:`1px solid ${C.accent}`, background:C.accentSoft, color:C.accent, fontSize:12, cursor:"pointer", fontWeight:700, fontFamily:"inherit", whiteSpace:"nowrap" }}>{buFilter} ✕</button>}
        </div>
        <div style={{ display:"flex", gap:8, flexShrink:0 }}>
          <div style={{ display:"flex", background:C.surfaceUp, borderRadius:8, border:`1px solid ${C.border}`, overflow:"hidden" }}>
            {[{id:"kanban",label:"칸반"},{id:"list",label:"리스트"}].map(v=><button key={v.id} onClick={()=>setView(v.id)} style={{ padding:"7px 14px", background:view===v.id?C.accent:"transparent", color:view===v.id?C.btnText:C.textMuted, border:"none", cursor:"pointer", fontSize:13, fontWeight:600, fontFamily:"inherit", whiteSpace:"nowrap" }}>{v.label}</button>)}
          </div>
          {isAdmin && <Btn variant="ghost" onClick={()=>setMoveModal(true)} style={{ whiteSpace:"nowrap" }}>{"신사업 개발로 이동"}</Btn>}
          <Btn onClick={()=>setAddModal(true)} style={{ whiteSpace:"nowrap" }}>{"+ 영업기회 추가"}</Btn>
        </div>
      </div>

      {view==="kanban"
        ? <KanbanBoard opps={filtered} clients={clients} onSelect={setSelected} onUpdate={onUpdateOpps}/>
        : <OppListView opps={filtered} clients={clients} onSelect={setSelected}/>}

      {addModal&&<OppFormModal clients={clients} onClose={()=>setAddModal(false)} onSave={data=>{onUpdateOpps(prev=>[...prev,data]);setAddModal(false);}}/>}
      {moveModal && <MoveToDevModal opps={opps} onClose={()=>setMoveModal(false)} onApply={ids=>{
        const t = today();
        onUpdateOpps(prev=>prev.map(o=>ids.includes(o.id) ? {
          ...o, track:"dev", stage:"사전검토", probability:0, businessUnit:"", oppType:"",
          devMoved:{ date:t, stage:o.stage, businessUnit:o.businessUnit||"", oppType:o.oppType||"", probability:o.probability||0 },
          stageHistory:[...(o.stageHistory||[]), { id:uid(), stage:"사전검토", date:t, note:"영업기회에서 신사업 개발로 이동", by:o.owner }],
        } : o));
        setMoveModal(false);
      }}/>}
    </div>}

    {/* ── 회의록 ── */}
    {pipeTab==="meetings" && <Meetings meetings={meetings||[]} onUpdate={onUpdateMeetings}/>}

    {/* ── 아카이브 ── */}
    {pipeTab==="archive" && <div>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20 }}>
        <div>
          <div style={{ fontSize:15, fontWeight:700, color:C.text, marginBottom:2 }}>아카이브된 영업기회</div>
          <div style={{ fontSize:12, color:C.textMuted }}>삭제 대신 보관된 딜 · 복원하면 파이프라인으로 돌아옵니다</div>
        </div>
        <input value={archSearch} onChange={e=>setAS(e.target.value)} placeholder="검색..." style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 14px", color:C.text, fontSize:13, outline:"none", width:200 }}/>
      </div>

      {(!archived||archived.length===0) && (
        <Card style={{ textAlign:"center", padding:"60px 32px" }}>
          <div style={{ fontSize:36, marginBottom:12 }}>📦</div>
          <div style={{ fontSize:15, fontWeight:700, color:C.text, marginBottom:6 }}>아카이브가 비어 있습니다</div>
          <div style={{ fontSize:13, color:C.textMuted }}>영업기회 상세 페이지에서 📦 아카이브 버튼을 누르면 여기 보관됩니다</div>
        </Card>
      )}

      <div style={{ display:"grid", gap:10 }}>
        {(archived||[])
          .filter(o => { const q=archSearch.toLowerCase(); return !q||o.name.toLowerCase().includes(q)||(clients.find(c=>c.id===o.accountId)?.name||"").toLowerCase().includes(q); })
          .map(o => {
            const cl = clients.find(c=>c.id===o.accountId)||{};
            const s  = STAGE_MAP[o.stage]||{};
            return (
              <div key={o.id} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:12, padding:"16px 20px", display:"flex", alignItems:"center", gap:16, opacity:.85 }}>
                {/* Archive icon */}
                <div style={{ width:40, height:40, borderRadius:10, background:C.surfaceUp, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, flexShrink:0 }}>📦</div>

                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:14, fontWeight:700, color:C.text, marginBottom:2 }}>{o.name}</div>
                  <div style={{ fontSize:12, color:C.textMuted }}>
                    {cl.name} · {o.owner}
                    {o.archivedAt && <span style={{ marginLeft:10, color:C.textDim }}>아카이브: {o.archivedAt}</span>}
                  </div>
                </div>

                {/* Stage pill */}
                <span style={{ display:"inline-flex", alignItems:"center", gap:4, padding:"3px 10px", borderRadius:20, fontSize:12, fontWeight:700, color:s.color, background:`${s.color}15`, flexShrink:0 }}>
                  <span style={{ width:5, height:5, borderRadius:"50%", background:s.color }}/>{o.stage}
                </span>

                {/* Value */}
                <div style={{ textAlign:"right", flexShrink:0 }}>
                  <div style={{ fontSize:15, fontWeight:800, color:s.color }}>{fmt(o.value)}</div>
                  <div style={{ fontSize:12, color:C.textMuted }}>{o.probability}%</div>
                </div>

                {/* Restore + Admin delete */}
                <div style={{ display:"flex", gap:8, flexShrink:0 }}>
                  <Btn size="sm" variant="ghost" onClick={()=>{ if(window.confirm(`"${o.name}"을 파이프라인으로 복원하시겠습니까?`)) onRestore(o); }}>
                    ↩ 복원
                  </Btn>
                  {isAdmin && (
                    <Btn size="sm" variant="danger" onClick={()=>{ if(window.confirm(`⚠️ "${o.name}"을 영구 삭제하시겠습니까?\n되돌릴 수 없습니다.`)) onRestore && onRestore({...o, _permDelete:true}); }}>
                      🗑 삭제
                    </Btn>
                  )}
                </div>
              </div>
            );
          })}
      </div>
    </div>}
  </div>;
}

// ─── CLIENT DB ────────────────────────────────────────────────────────────────
const INFLUENCE_LEVELS = ["결정권자", "강한 영향력", "검토자", "정보 수집자", "참고인"];
const INFLUENCE_COLOR  = { "결정권자":"#A8253A", "강한 영향력":"#8B5CF6", "검토자":"#3B6FE8", "정보 수집자":"#F59E0B", "참고인":"#64748B" };
const DEPT_LIST = ["구매팀","법무팀","기술팀","경영진","재무팀","IT팀","연구소","영업팀","기타"];

function ContactModal({ contact, contacts, onSave, onClose }) {
  const blank = { name:"", title:"", dept:"구매팀", phone:"", email:"", primary:false,
    address:"", birthday:"", hobby:"", family:"", keyNote:"", influence:"검토자", reportsTo:"" };
  const [f,sF] = useState(contact ? { ...blank, ...contact } : blank);
  const [tab, setTab] = useState("basic");
  const s = k => v => sF(p=>({...p,[k]:v}));

  const tabStyle = (id) => ({
    padding:"8px 16px", background:"none", border:"none", cursor:"pointer", fontFamily:"inherit",
    borderBottom:`2px solid ${tab===id?C.accent:"transparent"}`, color:tab===id?C.accent:C.textMuted,
    fontWeight:tab===id?700:500, fontSize:13, marginBottom:-1,
  });

  // contacts excluding self for reportsTo
  const others = (contacts||[]).filter(c => c.id !== contact?.id);

  return <Modal title={contact?"담당자 수정":"담당자 추가"} onClose={onClose}>
    {/* Sub-tabs */}
    <div style={{ display:"flex", borderBottom:`1px solid ${C.border}`, marginBottom:20 }}>
      <button style={tabStyle("basic")}    onClick={()=>setTab("basic")}>기본 정보</button>
      <button style={tabStyle("personal")} onClick={()=>setTab("personal")}>개인 정보</button>
      <button style={tabStyle("relation")} onClick={()=>setTab("relation")}>관계 & 영향력</button>
    </div>

    {tab==="basic" && <div>
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
        <Inp label="이름"     value={f.name}  onChange={s("name")}/>
        <Inp label="직책"     value={f.title} onChange={s("title")}/>
        <Sel label="부서"     value={f.dept}  onChange={s("dept")} options={DEPT_LIST}/>
        <Inp label="전화번호" value={f.phone} onChange={s("phone")} placeholder="010-0000-0000"/>
        <div style={{ gridColumn:"1/-1" }}>
          <Inp label="이메일" value={f.email} onChange={s("email")} placeholder="name@company.com"/>
        </div>
      </div>
      <label style={{ display:"flex", alignItems:"center", gap:8, cursor:"pointer", marginBottom:8 }}>
        <input type="checkbox" checked={f.primary} onChange={e=>sF(p=>({...p,primary:e.target.checked}))}/>
        <span style={{ fontSize:13, color:C.text }}>주 담당자로 설정</span>
      </label>
    </div>}

    {tab==="personal" && <div>
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
        <Inp label="자택 주소"  value={f.address}  onChange={s("address")}  placeholder="서울시 강남구..."/>
        <Inp label="생년월일"   value={f.birthday} onChange={s("birthday")} type="date"/>
        <div style={{ gridColumn:"1/-1" }}>
          <Inp label="취미 / 관심사" value={f.hobby} onChange={s("hobby")} placeholder="골프, 와인, 독서 등"/>
        </div>
        <div style={{ gridColumn:"1/-1" }}>
          <Inp label="가족 사항 (자녀 등)" value={f.family} onChange={s("family")} multiline
            placeholder="예: 자녀 2명 (초등학생), 배우자 의사 직종, 장남 미국 유학 중"/>
        </div>
        <div style={{ gridColumn:"1/-1" }}>
          <Inp label="주요 사항 / 특이사항" value={f.keyNote} onChange={s("keyNote")} multiline
            placeholder="예: 매주 금요일 골프, 전 직장 삼성SDI 출신, 가격보다 신뢰 중시"/>
        </div>
      </div>
    </div>}

    {tab==="relation" && <div>
      <Sel label="영향력 수준" value={f.influence} onChange={s("influence")} options={INFLUENCE_LEVELS}/>
      <div style={{ marginBottom:16 }}>
        <div style={{ fontSize:12, color:C.textMuted, marginBottom:6, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase" }}>영향력 설명</div>
        <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
          {INFLUENCE_LEVELS.map(lv => (
            <div key={lv} style={{ display:"flex", alignItems:"center", gap:5, padding:"4px 10px", borderRadius:20, background:`${INFLUENCE_COLOR[lv]}15`, border:`1px solid ${INFLUENCE_COLOR[lv]}30` }}>
              <span style={{ width:6, height:6, borderRadius:"50%", background:INFLUENCE_COLOR[lv], flexShrink:0 }}/>
              <span style={{ fontSize:12, color:INFLUENCE_COLOR[lv], fontWeight:700 }}>{lv}</span>
            </div>
          ))}
        </div>
      </div>
      {others.length > 0 && <div style={{ marginBottom:16 }}>
        <label style={{ display:"block", fontSize:12, color:C.textMuted, marginBottom:6, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase" }}>상위 보고 대상 (Reports To)</label>
        <select value={f.reportsTo} onChange={e=>s("reportsTo")(e.target.value)} style={{ width:"100%", background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 14px", color:C.text, fontSize:14, outline:"none" }}>
          <option value="">— 없음 (최상위) —</option>
          {others.map(c => <option key={c.id} value={c.id}>{c.name} ({c.title})</option>)}
        </select>
      </div>}
    </div>}

    <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
      <Btn variant="ghost" onClick={onClose}>{"취소"}</Btn>
      <Btn onClick={()=>onSave({...f, id:contact?.id||uid()})}>{"저장"}</Btn>
    </div>
  </Modal>;
}

function ContactsTab({ contacts, onEdit, onDelete }) {
  const [cView, setCView] = useState("card");
  return (
    <div>
      <div style={{ display:"flex", background:C.surfaceUp, borderRadius:8, border:`1px solid ${C.border}`, overflow:"hidden", marginBottom:16, width:"fit-content" }}>
        {[{id:"card",label:"카드 보기"},{id:"org",label:"조직도"}].map(v=>(
          <button key={v.id} onClick={()=>setCView(v.id)} style={{ padding:"7px 16px", background:cView===v.id?C.accent:"transparent", color:cView===v.id?"#fff":C.textMuted, border:"none", cursor:"pointer", fontSize:12, fontWeight:600, fontFamily:"inherit" }}>{v.label}</button>
        ))}
      </div>

      {cView==="card" && <div>
        {contacts.length===0&&<div style={{ textAlign:"center", padding:"50px 0", color:C.textMuted }}>담당자 없음</div>}
        <div style={{ display:"grid", gap:14 }}>
          {contacts.map(c=>{
            const iColor = INFLUENCE_COLOR[c.influence||"검토자"] || C.textMuted;
            return <div key={c.id} style={{ background:C.surface, border:`1px solid ${c.primary?iColor:C.border}`, borderLeft:`4px solid ${iColor}`, borderRadius:12, padding:"18px 20px" }}>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:14 }}>
                <div style={{ display:"flex", gap:12, alignItems:"center" }}>
                  <div style={{ width:44, height:44, borderRadius:"50%", background:`${iColor}15`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, fontWeight:800, color:iColor }}>{c.name[0]}</div>
                  <div>
                    <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                      <span style={{ fontSize:15, fontWeight:700, color:C.text }}>{c.name}</span>
                      {c.primary&&<span style={{ fontSize:12, background:C.accentSoft, color:C.accent, padding:"2px 8px", borderRadius:10, fontWeight:700 }}>주담당</span>}
                      {c.influence&&<span style={{ fontSize:12, background:`${iColor}15`, color:iColor, padding:"2px 9px", borderRadius:10, fontWeight:700 }}>{c.influence}</span>}
                    </div>
                    <div style={{ fontSize:12, color:C.textMuted, marginTop:3 }}>{c.title}{c.dept?` · ${c.dept}`:""}</div>
                  </div>
                </div>
                <div style={{ display:"flex", gap:6 }}>
                  <Btn size="sm" variant="ghost" onClick={()=>onEdit(c)}>{"수정"}</Btn>
                  <Btn size="sm" variant="danger" onClick={()=>onDelete(c.id)}>삭제</Btn>
                </div>
              </div>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8, marginBottom:(c.hobby||c.family||c.keyNote)?12:0 }}>
                {c.phone&&<a href={`tel:${c.phone}`} style={{ fontSize:12, color:C.textMuted, textDecoration:"none" }}>📞 {c.phone}</a>}
                {c.email&&<a href={`mailto:${c.email}`} style={{ fontSize:12, color:C.textMuted, textDecoration:"none" }}>✉ {c.email}</a>}
                {c.address&&<div style={{ fontSize:12, color:C.textMuted }}>🏠 {c.address}</div>}
                {c.birthday&&<div style={{ fontSize:12, color:C.textMuted }}>🎂 {c.birthday}</div>}
              </div>
              {(c.hobby||c.family||c.keyNote)&&<div style={{ borderTop:`1px solid ${C.border}`, paddingTop:12, display:"flex", flexDirection:"column", gap:6 }}>
                {c.hobby  &&<div style={{ fontSize:12, color:C.text }}><span style={{ color:C.textMuted, fontWeight:600 }}>취미/관심사</span>　{c.hobby}</div>}
                {c.family &&<div style={{ fontSize:12, color:C.text }}><span style={{ color:C.textMuted, fontWeight:600 }}>가족 사항</span>　　{c.family}</div>}
                {c.keyNote&&<div style={{ fontSize:12, color:C.text, background:C.yellowSoft, borderRadius:6, padding:"6px 10px", marginTop:2 }}><span style={{ color:C.yellow, fontWeight:700 }}>📌 주요사항</span>　{c.keyNote}</div>}
              </div>}
              {c.reportsTo&&(()=>{const mgr=contacts.find(x=>x.id===c.reportsTo); return mgr?<div style={{ marginTop:10, fontSize:12, color:C.textMuted }}>↑ 보고 대상: <strong style={{ fontWeight:600, color:C.text }}>{mgr.name} ({mgr.title})</strong></div>:null;})()}
            </div>;
          })}
        </div>
      </div>}

      {cView==="org" && <OrgChart contacts={contacts}/>}
    </div>
  );
}
function OrgChart({ contacts }) {
  const [expanded, setExpanded] = useState({});

  if (contacts.length === 0) return (
    <div style={{ textAlign:"center", padding:"50px 0", color:C.textMuted }}>담당자를 추가하면 조직도가 표시됩니다</div>
  );

  // Build hierarchy tree
  const roots = contacts.filter(c => !c.reportsTo || !contacts.find(x => x.id === c.reportsTo));
  const getChildren = (parentId) => contacts.filter(c => c.reportsTo === parentId);

  const renderNode = (c, depth = 0) => {
    const children  = getChildren(c.id);
    const influence = c.influence || "검토자";
    const iColor    = INFLUENCE_COLOR[influence] || C.textMuted;
    const isEx      = expanded[c.id] !== false; // expanded by default

    return (
      <div key={c.id} style={{ marginLeft: depth > 0 ? 32 : 0, marginBottom: depth === 0 ? 16 : 8 }}>
        <div style={{ display:"flex", alignItems:"stretch", gap:0 }}>
          {/* Tree line */}
          {depth > 0 && (
            <div style={{ display:"flex", alignItems:"center", marginRight:12 }}>
              <div style={{ width:20, height:2, background:C.border }}/>
            </div>
          )}
          {/* Node card */}
          <div style={{
            flex:1, background:C.surface, border:`1.5px solid ${c.primary?iColor:C.border}`,
            borderLeft:`4px solid ${iColor}`, borderRadius:10, padding:"12px 16px",
            boxShadow: c.primary ? `0 2px 12px ${iColor}20` : "none",
          }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start" }}>
              <div style={{ display:"flex", gap:10, alignItems:"center" }}>
                <div style={{ width:36, height:36, borderRadius:"50%", background:`${iColor}18`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:14, fontWeight:800, color:iColor, flexShrink:0 }}>
                  {c.name[0]}
                </div>
                <div>
                  <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                    <span style={{ fontSize:14, fontWeight:700, color:C.text }}>{c.name}</span>
                    {c.primary && <span style={{ fontSize:12, background:C.accentSoft, color:C.accent, padding:"2px 7px", borderRadius:10, fontWeight:700 }}>주담당</span>}
                    <span style={{ fontSize:12, background:`${iColor}15`, color:iColor, padding:"2px 8px", borderRadius:10, fontWeight:700 }}>{influence}</span>
                  </div>
                  <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>{c.title}{c.dept ? ` · ${c.dept}` : ""}</div>
                </div>
              </div>
              <div style={{ display:"flex", gap:8, alignItems:"center" }}>
                {c.phone && <a href={`tel:${c.phone}`} style={{ fontSize:12, color:C.textMuted, textDecoration:"none" }}>📞</a>}
                {c.email && <a href={`mailto:${c.email}`} style={{ fontSize:12, color:C.textMuted, textDecoration:"none" }}>✉</a>}
                {children.length > 0 && (
                  <button onClick={()=>setExpanded(e=>({...e,[c.id]:!isEx}))} style={{ background:"none", border:"none", cursor:"pointer", color:C.textMuted, fontSize:13, padding:"2px 6px" }}>
                    {isEx ? "▲" : "▼"} {children.length}
                  </button>
                )}
              </div>
            </div>

            {/* Personal details snippet */}
            {(c.hobby || c.keyNote || c.family) && (
              <div style={{ marginTop:10, paddingTop:8, borderTop:`1px solid ${C.border}`, display:"flex", flexDirection:"column", gap:4 }}>
                {c.hobby    && <div style={{ fontSize:12, color:C.textMuted }}>🎯 <strong style={{ fontWeight:600 }}>취미:</strong> {c.hobby}</div>}
                {c.family   && <div style={{ fontSize:12, color:C.textMuted }}>👨‍👩‍👧 <strong style={{ fontWeight:600 }}>가족:</strong> {c.family}</div>}
                {c.keyNote  && <div style={{ fontSize:12, color:C.textMuted }}>📌 <strong style={{ fontWeight:600 }}>주요사항:</strong> {c.keyNote}</div>}
              </div>
            )}
          </div>
        </div>

        {/* Children */}
        {isEx && children.length > 0 && (
          <div style={{ marginLeft: 16, marginTop:8, paddingLeft:16, borderLeft:`2px dashed ${C.border}` }}>
            {children.map(child => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  // Unattached contacts (reportsTo set but target not found)
  const allRendered = new Set();
  const collectIds = (c) => { allRendered.add(c.id); getChildren(c.id).forEach(collectIds); };
  roots.forEach(collectIds);
  const orphans = contacts.filter(c => !allRendered.has(c.id));

  return (
    <div>
      {/* Legend */}
      <div style={{ display:"flex", gap:10, flexWrap:"wrap", marginBottom:20, padding:"10px 14px", background:C.surfaceUp, borderRadius:8, border:`1px solid ${C.border}` }}>
        <span style={{ fontSize:12, color:C.textMuted, fontWeight:700, marginRight:4 }}>영향력:</span>
        {INFLUENCE_LEVELS.map(lv => (
          <div key={lv} style={{ display:"flex", alignItems:"center", gap:5 }}>
            <span style={{ width:8, height:8, borderRadius:"50%", background:INFLUENCE_COLOR[lv], flexShrink:0 }}/>
            <span style={{ fontSize:12, color:INFLUENCE_COLOR[lv], fontWeight:700 }}>{lv}</span>
          </div>
        ))}
      </div>

      {/* Tree */}
      {roots.map(r => renderNode(r, 0))}

      {/* Orphans */}
      {orphans.length > 0 && (
        <div style={{ marginTop:16 }}>
          <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:10 }}>기타 (계층 미설정)</div>
          {orphans.map(c => renderNode(c, 0))}
        </div>
      )}
    </div>
  );
}

function DBHistoryModal({ item, onSave, onClose }) {
  const [f,sF]=useState(item||{date:today(),type:"방문미팅",content:"",by:""});
  const s=k=>v=>sF(p=>({...p,[k]:v}));
  return <Modal title={item?"히스토리 수정":"미팅/접촉 기록"} onClose={onClose}>
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
      <Inp label="날짜" type="date" value={f.date} onChange={s("date")}/>
      <Sel label="유형" value={f.type} onChange={s("type")} options={DB_CONTACT_TYPES}/>
      <div style={{ gridColumn:"1/-1" }}><Inp label="내용" value={f.content} onChange={s("content")} multiline/></div>
      <Inp label="작성자" value={f.by} onChange={s("by")}/>
    </div>
    <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}><Btn variant="ghost" onClick={onClose}>{"취소"}</Btn><Btn onClick={()=>onSave({...f,id:item?.id||uid()})}>{"저장"}</Btn></div>
  </Modal>;
}

function DBFileModal({ onSave, onClose }) {
  const [f,sF]=useState({name:"",url:"",type:"제안서",date:today()});
  const s=k=>v=>sF(p=>({...p,[k]:v}));
  return <Modal title="파일 추가" onClose={onClose}>
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
      <Inp label="파일명" value={f.name} onChange={s("name")} placeholder="파일명.pdf"/>
      <Sel label="유형" value={f.type} onChange={s("type")} options={FILE_TYPES}/>
      <div style={{ gridColumn:"1/-1" }}><Inp label="링크 URL" value={f.url} onChange={s("url")} placeholder="https://..."/></div>
      <Inp label="날짜" type="date" value={f.date} onChange={s("date")}/>
    </div>
    <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}><Btn variant="ghost" onClick={onClose}>{"취소"}</Btn><Btn onClick={()=>f.name&&onSave({...f,id:uid()})}>추가</Btn></div>
  </Modal>;
}

// ─── CLIENT NEWS MONITOR ─────────────────────────────────────────────────────
function ClientNewsMonitor({ client, industry }) {
  const [news,       setNews]    = useState(null);   // { summary, articles, salesTips }
  const [loading,    setLoading] = useState(false);
  const [lastFetched,setLF]      = useState(null);
  const [category,   setCat]     = useState("전체"); // 전체 | 경영 | 재무 | 산업 | ESG

  const fetchNews = async () => {
    setLoading(true);
    setNews(null);

    const prompt = `당신은 영업 인텔리전스 전문가입니다.
"${client.name}" (업종: ${industry||client.industry||"일반"})에 대해 최근 동향을 분석해주세요.

웹 검색을 통해 다음을 조사하고 영업 담당자에게 유용한 형식으로 정리해주세요:

1. 최근 주요 뉴스 및 이슈 (최근 3개월 기준)
2. 경영/재무 동향 (투자, 실적, 조직 변화 등)
3. 산업/시장 동향 (시장 트렌드, 규제 변화 등)
4. 영업 기회 포인트 (이 뉴스가 우리 영업에 어떤 의미인지)

반드시 아래 JSON 형식으로만 답변하세요. 다른 텍스트 없이 JSON만 출력하세요:
{
  "summary": "2~3줄 핵심 요약",
  "articles": [
    {
      "category": "경영|재무|산업|ESG 중 하나",
      "title": "뉴스 제목",
      "content": "2~3줄 내용 요약",
      "date": "YYYY-MM 또는 최근",
      "impact": "high|medium|low",
      "impactDesc": "영업 관점에서의 의미"
    }
  ],
  "salesTips": [
    "이 고객사에 접근할 때 활용할 수 있는 구체적인 영업 포인트 1",
    "영업 포인트 2",
    "영업 포인트 3"
  ],
  "lastUpdated": "${new Date().toISOString().slice(0,10)}"
}`;

    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method:"POST",
        headers:{ "Content-Type":"application/json" },
        body: JSON.stringify({
          model:"claude-sonnet-4-5",
          max_tokens:2000,
          tools:[{ type:"web_search_20250305", name:"web_search" }],
          messages:[{ role:"user", content:prompt }]
        })
      });
      const data = await res.json();

      // web_search 사용 시 여러 content 블록이 섞임 — text 블록만 합치기
      const textBlocks = (data.content||[]).filter(b=>b.type==="text").map(b=>b.text).join("");

      // JSON 추출 — 코드펜스 안에 있을 수도, 그냥 텍스트일 수도 있음
      const jsonMatch = textBlocks.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error("JSON not found in response");
      const parsed = JSON.parse(jsonMatch[0]);
      setNews(parsed);
      setLF(new Date().toLocaleString("ko-KR"));
    } catch(e) {
      console.error("News fetch error:", e);
      setNews({ error: true, summary:`뉴스를 불러오는 데 실패했습니다. (${e.message}) 잠시 후 다시 시도해주세요.` });
    }
    setLoading(false);
  };

  const impactColor = { high:C.red, medium:C.yellow, low:C.green };
  const impactLabel = { high:"높음", medium:"중간", low:"낮음" };
  const categories  = ["전체","경영","재무","산업","ESG"];

  const filtered = news?.articles?.filter(a => category==="전체" || a.category===category) || [];

  return (
    <div>
      {/* Header */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:20 }}>
        <div>
          <div style={{ fontSize:15, fontWeight:700, color:C.text, marginBottom:4 }}>
            📰 {client.name} 뉴스 모니터링
          </div>
          <div style={{ fontSize:12, color:C.textMuted }}>
            AI가 웹을 검색하여 최신 동향과 영업 인사이트를 제공합니다
            {lastFetched && <span style={{ marginLeft:10, color:C.textDim }}>마지막 업데이트: {lastFetched}</span>}
          </div>
        </div>
        <Btn onClick={fetchNews} style={{ minWidth:120 }}>
          {loading ? "검색 중..." : news ? "🔄 새로고침" : "🔍 뉴스 검색"}
        </Btn>
      </div>

      {/* Initial state */}
      {!news && !loading && (
        <Card style={{ textAlign:"center", padding:"60px 32px" }}>
          <div style={{ fontSize:40, marginBottom:16 }}>📰</div>
          <div style={{ fontSize:16, fontWeight:700, color:C.text, marginBottom:8 }}>{client.name} 최신 동향을 검색해보세요</div>
          <div style={{ fontSize:13, color:C.textMuted, marginBottom:24, lineHeight:1.7 }}>
            AI가 실시간으로 웹을 검색하여<br/>
            경영·재무·산업 동향과 영업 포인트를 정리해드립니다
          </div>
          <Btn onClick={fetchNews}>🔍 지금 검색하기</Btn>
        </Card>
      )}

      {/* Loading */}
      {loading && (
        <Card style={{ textAlign:"center", padding:"60px 32px" }}>
          <div style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:16 }}>
            <div style={{ width:40, height:40, border:`3px solid ${C.border}`, borderTop:`3px solid ${C.accent}`, borderRadius:"50%", animation:"spin 1s linear infinite" }}/>
            <div style={{ fontSize:15, fontWeight:600, color:C.text }}>AI가 웹을 검색 중입니다...</div>
            <div style={{ fontSize:13, color:C.textMuted }}>최신 뉴스와 영업 인사이트를 분석하고 있습니다</div>
          </div>
          <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        </Card>
      )}

      {/* Error */}
      {news?.error && (
        <Card style={{ padding:"32px" }}>
          <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:12 }}>
            <span style={{ fontSize:24 }}>⚠️</span>
            <div style={{ fontSize:14, fontWeight:700, color:C.red }}>뉴스 로드 실패</div>
          </div>
          <div style={{ fontSize:13, color:C.textMuted, marginBottom:16 }}>{news.summary}</div>
          <Btn onClick={fetchNews}>다시 시도</Btn>
        </Card>
      )}

      {/* Results */}
      {news && !news.error && !loading && (
        <div style={{ display:"grid", gap:16 }}>

          {/* Summary card */}
          <Card style={{ background:`${C.accent}08`, border:`1px solid ${C.accentGlow}` }}>
            <div style={{ fontSize:12, color:C.accent, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:8 }}>핵심 요약</div>
            <div style={{ fontSize:14, color:C.text, lineHeight:1.8 }}>{news.summary}</div>
          </Card>

          {/* Sales tips */}
          {news.salesTips?.length > 0 && (
            <Card style={{ background:`${C.green}08`, border:`1px solid ${C.green}25` }}>
              <div style={{ fontSize:12, color:C.green, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:12 }}>💼 영업 활용 포인트</div>
              <div style={{ display:"grid", gap:8 }}>
                {news.salesTips.map((tip,i)=>(
                  <div key={i} style={{ display:"flex", gap:10, alignItems:"flex-start" }}>
                    <div style={{ width:22, height:22, borderRadius:6, background:`${C.green}20`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:12, fontWeight:800, color:C.green, flexShrink:0 }}>{i+1}</div>
                    <div style={{ fontSize:13, color:C.text, lineHeight:1.6 }}>{tip}</div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Category filter */}
          <div style={{ display:"flex", gap:8 }}>
            {categories.map(cat=>(
              <button key={cat} onClick={()=>setCat(cat)} style={{ padding:"6px 14px", borderRadius:20, border:`1px solid ${category===cat?C.accent:C.border}`, background:category===cat?C.accentSoft:"transparent", color:category===cat?C.accent:C.textMuted, fontSize:12, fontWeight:600, cursor:"pointer" }}>
                {cat} {cat!=="전체"&&news.articles?.filter(a=>a.category===cat).length > 0 ? `(${news.articles.filter(a=>a.category===cat).length})` : ""}
              </button>
            ))}
          </div>

          {/* Articles */}
          <div style={{ display:"grid", gap:12 }}>
            {filtered.length===0 && <div style={{ textAlign:"center", padding:"32px 0", color:C.textMuted }}>해당 카테고리 뉴스가 없습니다</div>}
            {filtered.map((article,i)=>{
              const ic = impactColor[article.impact] || C.textMuted;
              return (
                <Card key={i} style={{ padding:"18px 20px" }}>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:10 }}>
                    <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap" }}>
                      <span style={{ fontSize:12, background:`${ic}15`, color:ic, padding:"2px 9px", borderRadius:10, fontWeight:700 }}>
                        영향도 {impactLabel[article.impact]||"—"}
                      </span>
                      <span style={{ fontSize:12, background:C.surfaceUp, color:C.textMuted, padding:"2px 9px", borderRadius:10, fontWeight:600, border:`1px solid ${C.border}` }}>
                        {article.category}
                      </span>
                      {article.date && <span style={{ fontSize:12, color:C.textDim }}>{article.date}</span>}
                    </div>
                  </div>
                  <div style={{ fontSize:14, fontWeight:700, color:C.text, marginBottom:8, lineHeight:1.5 }}>{article.title}</div>
                  <div style={{ fontSize:13, color:C.textMuted, lineHeight:1.7, marginBottom:10 }}>{article.content}</div>
                  {article.impactDesc && (
                    <div style={{ display:"flex", gap:8, padding:"8px 12px", background:C.surfaceUp, borderRadius:8, borderLeft:`3px solid ${ic}` }}>
                      <span style={{ fontSize:12, color:ic, fontWeight:700, flexShrink:0 }}>영업 시사점</span>
                      <span style={{ fontSize:12, color:C.text }}>{article.impactDesc}</span>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function ClientDetail({ client, db, onUpdateDb, onBack, opps, onNavigateToPipeline }) {
  const data=db[client.id]||{bizNo:"",address:"",size:"",founded:"",website:"",note:"",contacts:[],history:[],files:[]};
  const [subTab,setST]=useState("info");
  const [cModal,setCM]=useState(null);
  const [hModal,setHM]=useState(null);
  const [fModal,setFM]=useState(false);
  const [editing,setEdit]=useState(false);
  const [form,setForm]=useState({bizNo:data.bizNo,address:data.address,size:data.size,founded:data.founded,website:data.website,note:data.note});
  const update=patch=>onUpdateDb(prev=>({...prev,[client.id]:{...data,...patch}}));
  const clientOpps=opps.filter(o=>o.accountId===client.id);
  const subTabs=[
    {id:"info",    label:"기본 정보"},
    {id:"contacts",label:`담당자 (${data.contacts.length})`},
    {id:"history", label:`히스토리 (${data.history.length})`},
    {id:"files",   label:`파일 (${data.files.length})`},
    {id:"opps",    label:`영업기회 (${clientOpps.length})`},
    {id:"news",    label:"📰 뉴스 모니터링"},
  ];
  return <div>
    <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:24 }}>
      <button onClick={onBack} style={{ background:"none", border:"none", color:C.textMuted, cursor:"pointer", fontSize:13, padding:0, fontFamily:"inherit" }}>← 고객사 DB</button>
      <span style={{ color:C.textDim }}>/</span>
      <span style={{ fontSize:13, color:C.text, fontWeight:600 }}>{client.name}</span>
    </div>
    <div style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:16, padding:"22px 28px", marginBottom:24 }}>
      <div style={{ display:"flex", alignItems:"center", gap:14 }}>
        <div style={{ width:50, height:50, borderRadius:14, background:C.accentSoft, display:"flex", alignItems:"center", justifyContent:"center", fontSize:22, fontWeight:900, color:C.accent }}>{client.name[0]}</div>
        <div style={{ flex:1 }}>
          <div style={{ fontSize:20, fontWeight:900, color:C.text }}>{client.name}</div>
          <div style={{ fontSize:13, color:C.textMuted, marginTop:2 }}>{client.industry} · {client.owner} 담당</div>
        </div>
        {/* AVL 뱃지 */}
        {(()=>{
          const avl = AVL_STATUS.find(a=>a.id===(data.avlStatus||"미등록"));
          return (
            <div style={{ textAlign:"right", flexShrink:0 }}>
              <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:4 }}>AVL 등록</div>
              <select value={data.avlStatus||"미등록"} onChange={e=>update({avlStatus:e.target.value, avlUpdatedAt:today()})}
                style={{ background:avl.bg, border:`1.5px solid ${avl.color}40`, color:avl.color, borderRadius:8, padding:"5px 12px", fontSize:12, fontWeight:700, outline:"none", cursor:"pointer" }}>
                {AVL_STATUS.map(a=><option key={a.id} value={a.id}>{a.id}</option>)}
              </select>
              {/* 업데이트 날짜 */}
              {data.avlUpdatedAt && (
                <div style={{ fontSize:12, color:C.textDim, marginTop:3 }}>
                  {data.avlStatus==="등록완료" ? "✅ 완료" : "업데이트"} {data.avlUpdatedAt}
                </div>
              )}
              {/* 등록완료 시 연결된 딜 표시 */}
              {data.avlStatus==="등록완료" && data.avlOppName && (
                <div style={{ fontSize:12, color:C.accent, marginTop:2, maxWidth:140, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
                  📦 {data.avlOppName}
                </div>
              )}
            </div>
          );
        })()}
      </div>
    </div>
    <TabBar tabs={subTabs} active={subTab} onChange={setST}/>
    {subTab==="info"&&(editing?<div>
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
        <Inp label="사업자등록번호" value={form.bizNo} onChange={v=>setForm(p=>({...p,bizNo:v}))}/><Inp label="설립연도" value={form.founded} onChange={v=>setForm(p=>({...p,founded:v}))}/>
        <Inp label="기업규모" value={form.size} onChange={v=>setForm(p=>({...p,size:v}))}/><Inp label="웹사이트" value={form.website} onChange={v=>setForm(p=>({...p,website:v}))}/>
        <div style={{ gridColumn:"1/-1" }}><Inp label="주소" value={form.address} onChange={v=>setForm(p=>({...p,address:v}))}/></div>
        <div style={{ gridColumn:"1/-1" }}><Inp label="영업 메모" value={form.note} onChange={v=>setForm(p=>({...p,note:v}))} multiline/></div>
      </div>
      <div style={{ display:"flex", gap:10 }}><Btn variant="ghost" onClick={()=>setEdit(false)}>{"취소"}</Btn><Btn onClick={()=>{update(form);setEdit(false);}}>{"저장"}</Btn></div>
    </div>:<div>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:12, marginBottom:14 }}>
        {[{label:"사업자번호",value:data.bizNo},{label:"기업규모",value:data.size},{label:"설립연도",value:data.founded?`${data.founded}년`:""},{label:"웹사이트",value:data.website,link:true}].map(it=><div key={it.label} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 14px" }}>
          <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:5 }}>{it.label}</div>
          {it.link&&it.value?<a href={it.value} target="_blank" rel="noopener noreferrer" style={{ fontSize:13, color:C.accent, textDecoration:"none" }}>{it.value}</a>:<div style={{ fontSize:13, color:it.value?C.text:C.textDim }}>{it.value||"—"}</div>}
        </div>)}
      </div>
      <div style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 16px", marginBottom:12 }}><div style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:5 }}>주소</div><div style={{ fontSize:13, color:data.address?C.text:C.textDim }}>{data.address||"—"}</div></div>
      <div style={{ background:C.accentSoft, border:`1px solid ${C.accentGlow}`, borderRadius:10, padding:"14px 16px", marginBottom:16 }}><div style={{ fontSize:12, color:C.accent, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:6 }}>영업 메모</div><div style={{ fontSize:13, color:C.text, lineHeight:1.7 }}>{data.note||"—"}</div></div>
      <Btn variant="ghost" size="sm" onClick={()=>{setForm({bizNo:data.bizNo,address:data.address,size:data.size,founded:data.founded,website:data.website,note:data.note});setEdit(true);}}>✏ 수정</Btn>
    </div>)}
    {subTab==="contacts"&&<div>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16 }}>
        <span style={{ fontSize:13, color:C.textMuted }}>{data.contacts.length}명 등록</span>
        <Btn onClick={()=>setCM("new")}>+ 담당자 추가</Btn>
      </div>
      <ContactsTab
        contacts={data.contacts}
        onEdit={c=>setCM(c)}
        onDelete={id=>update({contacts:data.contacts.filter(x=>x.id!==id)})}
      />
    </div>}
    {subTab==="history"&&<div>
      {/* Header */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:24 }}>
        <div>
          <div style={{ fontSize:15, fontWeight:700, color:C.text }}>미팅 / 접촉 히스토리</div>
          <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>총 {data.history.length}건의 기록</div>
        </div>
        <Btn onClick={()=>setHM("new")}>+ 기록 추가</Btn>
      </div>

      {/* Empty */}
      {data.history.length===0 && (
        <div style={{ textAlign:"center", padding:"60px 0" }}>
          <div style={{ fontSize:36, marginBottom:12 }}>📋</div>
          <div style={{ fontSize:15, fontWeight:700, color:C.text, marginBottom:6 }}>아직 기록이 없습니다</div>
          <div style={{ fontSize:13, color:C.textMuted, marginBottom:20 }}>미팅, 통화, 이메일 등 모든 접촉 기록을 남겨보세요</div>
          <Btn onClick={()=>setHM("new")}>+ 첫 기록 추가</Btn>
        </div>
      )}

      {/* Timeline */}
      {(()=>{
        const sorted = [...data.history].sort((a,b)=>b.date.localeCompare(a.date));

        // 월별 그룹핑
        const groups = {};
        sorted.forEach(h => {
          const key = h.date?.slice(0,7) || "기타"; // "2026-01"
          if (!groups[key]) groups[key] = [];
          groups[key].push(h);
        });

        const TYPE_CFG = {
          "방문미팅": { icon:"🤝", color:C.accent },
          "전화통화": { icon:"📞", color:C.green },
          "화상회의": { icon:"💻", color:"#A78BFA" },
          "이메일":   { icon:"✉️",  color:C.yellow },
          "식사미팅": { icon:"🍽",  color:"#F472B6" },
          "계약체결": { icon:"📝", color:C.green },
          "기타":     { icon:"📌", color:C.textMuted },
        };

        return Object.entries(groups).map(([month, items]) => {
          const [y, m] = month.split("-");
          const monthLabel = month==="기타" ? "기타" : `${y}년 ${parseInt(m)}월`;

          return (
            <div key={month} style={{ marginBottom:32 }}>
              {/* 월 헤더 */}
              <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:20 }}>
                <div style={{ fontSize:12, fontWeight:800, color:C.textMuted, letterSpacing:".05em", whiteSpace:"nowrap" }}>{monthLabel}</div>
                <div style={{ flex:1, height:1, background:C.border }}/>
                <div style={{ fontSize:12, color:C.textDim }}>{items.length}건</div>
              </div>

              {/* 타임라인 아이템 */}
              <div style={{ position:"relative", paddingLeft:36 }}>
                {/* 세로선 */}
                <div style={{ position:"absolute", left:10, top:8, bottom:0, width:2, background:`linear-gradient(to bottom, ${C.border}, transparent)`, borderRadius:1 }}/>

                {items.map((h, idx) => {
                  const tc = TYPE_CFG[h.type] || TYPE_CFG["기타"];
                  return (
                    <div key={h.id} style={{ position:"relative", marginBottom: idx < items.length-1 ? 20 : 0 }}>
                      {/* 도트 */}
                      <div style={{ position:"absolute", left:-28, top:14, width:18, height:18, borderRadius:"50%", background:C.surface, border:`2px solid ${tc.color}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:9, boxShadow:`0 0 0 3px ${tc.color}18` }}>
                        {tc.icon}
                      </div>

                      {/* 카드 */}
                      <div style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:12, overflow:"hidden", boxShadow:"0 1px 4px rgba(0,0,0,.05)" }}>
                        {/* 카드 헤더 */}
                        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"12px 16px", borderBottom:`1px solid ${C.border}`, background:C.surfaceUp }}>
                          <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                            <span style={{ fontSize:12, fontWeight:700, padding:"3px 10px", borderRadius:20, background:`${tc.color}12`, color:tc.color }}>
                              {tc.icon} {h.type}
                            </span>
                            <span style={{ fontSize:12, color:C.textMuted }}>
                              {h.date?.replace(/-/g,".")}
                            </span>
                            {h.by && (
                              <span style={{ fontSize:12, color:C.textDim, display:"flex", alignItems:"center", gap:4 }}>
                                <span style={{ width:16, height:16, borderRadius:"50%", background:C.accentSoft, display:"inline-flex", alignItems:"center", justifyContent:"center", fontSize:8, fontWeight:800, color:C.accent }}>{h.by[0]}</span>
                                {h.by}
                              </span>
                            )}
                          </div>
                          <div style={{ display:"flex", gap:4 }}>
                            <button onClick={()=>setHM(h)} style={{ padding:"4px 10px", background:"transparent", border:`1px solid ${C.border}`, borderRadius:6, color:C.textMuted, fontSize:12, cursor:"pointer", fontFamily:"inherit" }}>수정</button>
                            <button onClick={()=>{ if(window.confirm("이 기록을 삭제하시겠습니까?")) update({history:data.history.filter(x=>x.id!==h.id)}); }} style={{ padding:"4px 10px", background:"transparent", border:`1px solid ${C.red}30`, borderRadius:6, color:C.red, fontSize:12, cursor:"pointer", fontFamily:"inherit" }}>삭제</button>
                          </div>
                        </div>

                        {/* 카드 본문 */}
                        <div style={{ padding:"14px 16px" }}>
                          <div style={{ fontSize:13, color:C.text, lineHeight:1.8, whiteSpace:"pre-wrap", wordBreak:"keep-all", overflowWrap:"break-word" }}>{h.content}</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        });
      })()}
    </div>}
    {subTab==="files"&&<div>
      <div style={{ display:"flex", justifyContent:"space-between", marginBottom:16 }}><span style={{ fontSize:13, color:C.textMuted }}>{data.files.length}건</span><Btn onClick={()=>setFM(true)}>+ 파일</Btn></div>
      {data.files.length===0&&<div style={{ textAlign:"center", padding:"50px 0", color:C.textMuted }}>파일 없음</div>}
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10 }}>
        {data.files.map(f=><div key={f.id} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"14px 16px", display:"flex", gap:12, alignItems:"center" }}>
          <div style={{ width:38, height:38, borderRadius:8, background:`${FILE_CLR[f.type]||C.textMuted}20`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, flexShrink:0 }}>{FILE_ICO[f.type]}</div>
          <div style={{ flex:1, minWidth:0 }}><div style={{ fontSize:13, fontWeight:700, color:C.text, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{f.name}</div><div style={{ fontSize:12, color:C.textMuted }}>{f.type} · {f.date}</div></div>
          <a href={f.url} target="_blank" rel="noopener noreferrer" style={{ fontSize:12, color:C.accent, textDecoration:"none" }}>열기↗</a>
          <Btn size="sm" variant="danger" onClick={()=>{ if(window.confirm(`파일 "${f.name}"을 삭제하시겠습니까?`)) update({files:data.files.filter(x=>x.id!==f.id)}); }}>삭제</Btn>
        </div>)}
      </div>
    </div>}
    {subTab==="opps"&&<div>
      <div style={{ fontSize:13, color:C.textMuted, marginBottom:16 }}>{client.name}의 영업기회 {clientOpps.length}건</div>
      {clientOpps.length===0&&<div style={{ textAlign:"center", padding:"50px 0", color:C.textMuted }}>연결된 영업기회 없음</div>}
      <div style={{ display:"grid", gap:8 }}>
        {clientOpps.map(o=>{
          const s=STAGE_MAP[o.stage]||{};
          return <div key={o.id} role="button" tabIndex={0} onClick={()=>onNavigateToPipeline&&onNavigateToPipeline(o)}
            style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"14px 18px", display:"flex", alignItems:"center", gap:16, cursor:onNavigateToPipeline?"pointer":"default", transition:"border-color .15s, box-shadow .15s" }}
            onMouseEnter={e=>{if(onNavigateToPipeline){e.currentTarget.style.borderColor=C.accent;e.currentTarget.style.boxShadow=`0 0 0 1px ${C.accentGlow}`;}}}
            onMouseLeave={e=>{e.currentTarget.style.borderColor=C.border;e.currentTarget.style.boxShadow="none";}}>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:14, fontWeight:700, color:C.text }}>{o.name}</div>
              <div style={{ fontSize:12, color:C.textMuted }}>{o.owner} · {o.closeDate}</div>
            </div>
            <StagePill stage={o.stage}/>
            <span style={{ fontSize:15, fontWeight:800, color:s.color }}>{fmt(o.value)}</span>
            {onNavigateToPipeline && <span style={{ fontSize:12, color:C.accent }}>→</span>}
          </div>;
        })}
      </div>
    </div>}

    {subTab==="news"&&<ClientNewsMonitor client={client} industry={data.industry||client.industry}/>}

    {cModal&&<ContactModal contact={cModal==="new"?null:cModal} contacts={data.contacts} onSave={c=>{const ex=data.contacts.find(x=>x.id===c.id);update({contacts:ex?data.contacts.map(x=>x.id===c.id?c:x):[...data.contacts,c]});setCM(null);}} onClose={()=>setCM(null)}/>}
    {hModal&&<DBHistoryModal item={hModal==="new"?null:hModal} onSave={h=>{const ex=data.history.find(x=>x.id===h.id);const list=ex?data.history.map(x=>x.id===h.id?h:x):[...data.history,h];update({history:list.sort((a,b)=>b.date.localeCompare(a.date))});setHM(null);}} onClose={()=>setHM(null)}/>}
    {fModal&&<DBFileModal onSave={f=>{update({files:[...data.files,f]});setFM(false);}} onClose={()=>setFM(false)}/>}
  </div>;
}

function ClientFormModal({ client, clients, onSave, onClose }) {
  const blank = { name:"", industry:"", owner:"" };
  const [f, sF]           = useState(client || blank);
  const [nameFocused, setNF] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const s = k => v => sF(p => ({...p, [k]:v}));

  const isEdit = !!client;

  // 기존 고객사 중 유사한 이름 찾기 (수정 모드일 때는 자기 자신 제외)
  const similar = (clients||[]).filter(c => {
    if (isEdit && c.id === client.id) return false;
    if (!f.name.trim()) return false;
    const a = c.name.toLowerCase().replace(/\s/g,"");
    const b = f.name.toLowerCase().replace(/\s/g,"");
    return a.includes(b) || b.includes(a);
  });

  const exactMatch = similar.find(c =>
    c.name.toLowerCase().replace(/\s/g,"") === f.name.toLowerCase().replace(/\s/g,"")
  );

  // 검색 드롭다운용 — 이름 입력 중 + 포커스 상태
  const suggestions = nameFocused && f.name.trim().length >= 1
    ? (clients||[]).filter(c => {
        if (isEdit && c.id === client.id) return false;
        return c.name.toLowerCase().includes(f.name.toLowerCase());
      }).slice(0, 5)
    : [];

  const handleSave = () => {
    if (!f.name.trim()) return;
    if (exactMatch && !confirmed) return; // 완전 중복은 확인 없이 막음
    onSave({...f, id: client?.id || uid()});
  };

  return <Modal title={client ? "고객사 수정" : "고객사 추가"} onClose={onClose}>

    {/* 고객사명 — 검색 드롭다운 포함 */}
    <div style={{ marginBottom:16, position:"relative" }}>
      <label style={{ display:"block", fontSize:12, color:C.textMuted, marginBottom:6, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase" }}>고객사명</label>
      <input
        value={f.name}
        onChange={e=>{ sF(p=>({...p,name:e.target.value})); setConfirmed(false); }}
        onFocus={()=>setNF(true)}
        onBlur={()=>setTimeout(()=>setNF(false), 150)}
        placeholder="예: 삼성전자"
        style={{ width:"100%", background:C.surfaceUp, border:`1px solid ${exactMatch?C.red:similar.length&&!confirmed?C.yellow:C.border}`, borderRadius:8, padding:"10px 14px", color:C.text, fontSize:14, outline:"none", boxSizing:"border-box" }}
      />

      {/* 자동완성 드롭다운 */}
      {suggestions.length > 0 && (
        <div style={{ position:"absolute", top:"calc(100% + 4px)", left:0, right:0, background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, boxShadow:"0 8px 24px rgba(0,0,0,.1)", zIndex:300, overflow:"hidden" }}>
          <div style={{ padding:"8px 12px", fontSize:12, color:C.textMuted, fontWeight:600, borderBottom:`1px solid ${C.border}` }}>기존 고객사</div>
          {suggestions.map(c=>(
            <div key={c.id} onMouseDown={()=>{ sF(p=>({...p,name:c.name,industry:c.industry||p.industry,owner:c.owner||p.owner})); setNF(false); }}
              style={{ padding:"10px 14px", cursor:"pointer", display:"flex", alignItems:"center", gap:10, borderBottom:`1px solid ${C.border}` }}
              onMouseEnter={e=>e.currentTarget.style.background=C.surfaceUp}
              onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
              <div style={{ width:28, height:28, borderRadius:7, background:C.accentSoft, display:"flex", alignItems:"center", justifyContent:"center", fontSize:13, fontWeight:800, color:C.accent, flexShrink:0 }}>{c.name[0]}</div>
              <div>
                <div style={{ fontSize:13, fontWeight:600, color:C.text }}>{c.name}</div>
                <div style={{ fontSize:12, color:C.textMuted }}>{c.industry} · {c.owner} 담당</div>
              </div>
              <span style={{ marginLeft:"auto", fontSize:12, color:C.textMuted }}>기존</span>
            </div>
          ))}
        </div>
      )}
    </div>

    {/* 완전 중복 경고 */}
    {exactMatch && (
      <div style={{ background:C.redSoft, border:`1px solid ${C.red}30`, borderRadius:10, padding:"12px 16px", marginBottom:16 }}>
        <div style={{ fontSize:13, fontWeight:700, color:C.red, marginBottom:4 }}>⚠️ 동일한 고객사가 이미 존재합니다</div>
        <div style={{ fontSize:12, color:C.textMuted, marginBottom:10 }}>
          <strong style={{ color:C.text }}>{exactMatch.name}</strong> · {exactMatch.industry} · {exactMatch.owner} 담당
        </div>
        <label style={{ display:"flex", alignItems:"center", gap:8, cursor:"pointer" }}>
          <input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>
          <span style={{ fontSize:12, color:C.textMuted }}>중복 확인 — 그래도 추가하겠습니다</span>
        </label>
      </div>
    )}

    {/* 유사 고객사 경고 (완전 중복 아닐 때) */}
    {similar.length > 0 && !exactMatch && (
      <div style={{ background:C.yellowSoft, border:`1px solid ${C.yellow}30`, borderRadius:10, padding:"12px 16px", marginBottom:16 }}>
        <div style={{ fontSize:13, fontWeight:700, color:C.yellow, marginBottom:6 }}>유사한 고객사가 있습니다</div>
        {similar.slice(0,3).map(c=>(
          <div key={c.id} style={{ fontSize:12, color:C.textMuted, marginBottom:4 }}>
            · <strong style={{ color:C.text }}>{c.name}</strong> · {c.industry} · {c.owner} 담당
          </div>
        ))}
        <div style={{ fontSize:12, color:C.textDim, marginTop:6 }}>동일 고객사가 아닌지 확인해주세요</div>
      </div>
    )}

    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
      <Inp label="업종" value={f.industry} onChange={s("industry")} placeholder="예: 반도체, 화학"/>
      <OwnerSelect label="영업 담당자" value={f.owner} onChange={s("owner")}/>
    </div>
    <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}>
      <Btn variant="ghost" onClick={onClose}>{"취소"}</Btn>
      <Btn onClick={handleSave} style={{ opacity: exactMatch && !confirmed ? 0.4 : 1 }}>{"저장"}</Btn>
    </div>
  </Modal>;
}

function ClientDB({ clients, onUpdateClients, db, onUpdateDb, opps, archivedClients, archivedDb, onArchiveClient, onRestoreClient, isAdmin, onNavigateToPipeline, selectedId, onSelectClient }) {
  const selected = selectedId ? ((clients||[]).find(c=>String(c.id)===String(selectedId)) || null) : null;
  const setSelected = (c) => onSelectClient(c || null);
  const [search,     setSearch]   = useState("");
  const [indFilter,  setInd]      = useState("전체");
  const [modal,      setModal]    = useState(null);
  const [clientTab,  setCTab]     = useState("active");
  const [archSearch, setAS]       = useState("");

  if (selected) return <ClientDetail client={selected} db={db} onUpdateDb={onUpdateDb} onBack={()=>setSelected(null)} opps={opps} onNavigateToPipeline={onNavigateToPipeline}/>;

  const industries = ["전체", ...new Set(clients.map(c => c.industry).filter(Boolean))];
  const list = clients
    .filter(c => indFilter==="전체" || c.industry===indFilter)
    .filter(c => {
      const q = search.toLowerCase();
      return !q || c.name.toLowerCase().includes(q) || (c.owner||"").toLowerCase().includes(q) || (c.industry||"").toLowerCase().includes(q);
    });

  const handleSave = (data) => {
    if (modal === "add") {
      onUpdateClients && onUpdateClients(prev => [...prev, data]);
    } else {
      onUpdateClients && onUpdateClients(prev => prev.map(c => c.id===data.id ? data : c));
    }
    setModal(null);
  };

  return <div>
    {/* Sub-tabs */}
    <div style={{ display:"flex", borderBottom:`1px solid ${C.border}`, marginBottom:20 }}>
      {[
        { id:"active",   label:`활성 고객사 (${clients.length})` },
        { id:"archived", label:`아카이브 (${archivedClients?.length||0})` },
      ].map(t=>(
        <button key={t.id} onClick={()=>setCTab(t.id)} style={{
          padding:"10px 22px", background:"none", border:"none", cursor:"pointer", fontFamily:"inherit",
          borderBottom:`2px solid ${clientTab===t.id?C.accent:"transparent"}`, marginBottom:-1,
          color:clientTab===t.id?C.accent:C.textMuted, fontWeight:clientTab===t.id?700:500, fontSize:14,
        }}>{t.label}</button>
      ))}
    </div>

    {/* ── 활성 고객사 ── */}
    {clientTab==="active" && <div>
      <div style={{ display:"flex", gap:12, marginBottom:20, flexWrap:"wrap", alignItems:"center" }}>
        <input value={search} onChange={e=>setSearch(e.target.value)} placeholder={"고객사명 / 담당자 검색..."} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"9px 14px", color:C.text, fontSize:14, outline:"none", width:260 }}/>
        {industries.map(ind=><button key={ind} onClick={()=>setInd(ind)} style={{ padding:"6px 14px", borderRadius:20, border:`1px solid ${indFilter===ind?C.accent:C.border}`, background:indFilter===ind?C.accentSoft:"transparent", color:indFilter===ind?C.accent:C.textMuted, fontSize:12, cursor:"pointer", fontWeight:600 }}>{ind}</button>)}
        <span style={{ marginLeft:"auto", fontSize:12, color:C.textMuted }}>{list.length}개</span>
        <Btn onClick={()=>setModal("add")}>{"+ 고객사 추가"}</Btn>
      </div>

      {list.length === 0 && (
        <Card style={{ textAlign:"center", padding:"60px 32px" }}>
          <div style={{ fontSize:36, marginBottom:12 }}>🏢</div>
          <div style={{ fontSize:16, fontWeight:700, color:C.text, marginBottom:8 }}>고객사가 없습니다</div>
          <div style={{ fontSize:13, color:C.textMuted, marginBottom:24 }}>고객사를 추가하고 담당자, 히스토리, 파일을 관리해보세요</div>
          <Btn onClick={()=>setModal("add")}>+ 첫 고객사 추가</Btn>
        </Card>
      )}

      <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:16 }}>
        {list.map(c=>{
          const d    = db[c.id]||{contacts:[],history:[],files:[]};
          const p    = d.contacts?.find(x=>x.primary)||d.contacts?.[0];
          const cOpps= opps.filter(o=>o.accountId===c.id);
          return <Card key={c.id} onClick={()=>setSelected(c)} style={{ padding:"20px 22px" }}>
            <div style={{ display:"flex", alignItems:"flex-start", gap:12, marginBottom:14 }}>
              <div style={{ width:42, height:42, borderRadius:12, background:C.accentSoft, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, fontWeight:900, color:C.accent, flexShrink:0 }}>{c.name[0]}</div>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:15, fontWeight:800, color:C.text }}>{c.name}</div>
                <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>{c.industry} · {c.owner} 담당</div>
              </div>
              <div style={{ display:"flex", gap:4 }} onClick={e=>e.stopPropagation()}>
                <button onClick={()=>setModal(c)} style={{ background:"none", border:"none", cursor:"pointer", color:C.textMuted, fontSize:13, padding:"2px 6px", borderRadius:4 }} title="수정">✏</button>
                <button onClick={()=>{ if(window.confirm(`"${c.name}"을 아카이브 하시겠습니까?\n담당자, 히스토리, 파일 등 모든 정보가 함께 보관됩니다.`)) onArchiveClient(c); }} style={{ background:"none", border:"none", cursor:"pointer", color:C.textMuted, fontSize:13, padding:"2px 6px", borderRadius:4 }} title="아카이브">📦</button>
              </div>
            </div>
            {(()=>{
              const st=[["담당자",d.contacts?.length||0,C.accent],["히스토리",d.history?.length||0,C.yellow],["파일",d.files?.length||0,C.green],["영업기회",cOpps.length,C.purple]].filter(x=>x[1]>0);
              return <div style={{ display:"flex", gap:14, flexWrap:"wrap", marginBottom:12, fontSize:13, color:C.textMuted, minHeight:20 }}>
                {st.length===0 ? <span style={{ color:C.textDim }}>등록된 정보 없음</span> : st.map(x=><span key={x[0]}>{x[0]} <b style={{ color:x[2], fontSize:15 }}>{x[1]}</b></span>)}
              </div>;
            })()}
            {p?<div style={{ display:"flex", alignItems:"center", gap:8, padding:"8px 10px", background:C.surfaceUp, borderRadius:8, marginBottom:10 }}>
              <div style={{ width:24, height:24, borderRadius:"50%", background:C.accentSoft, display:"flex", alignItems:"center", justifyContent:"center", fontSize:12, fontWeight:800, color:C.accent, flexShrink:0 }}>{p.name[0]}</div>
              <div style={{ flex:1, minWidth:0 }}><div style={{ fontSize:12, color:C.text, fontWeight:600 }}>{p.name}</div><div style={{ fontSize:12, color:C.textMuted, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{p.title}</div></div>
            </div>:<div style={{ padding:"8px 10px", background:C.surfaceUp, borderRadius:8, marginBottom:10, fontSize:12, color:C.textDim, textAlign:"center" }}>담당자 미등록</div>}
            <div style={{ borderTop:`1px solid ${C.border}`, paddingTop:10, display:"flex", justifyContent:"space-between", alignItems:"center" }}>
              <div style={{ fontSize:12, color:d.history?.[0]?C.textMuted:C.textDim }}>
                {d.history?.[0]?<span><span style={{ color:C.textDim }}>최근</span> · {d.history[0].date} {d.history[0].type}</span>:"접촉 기록 없음"}
              </div>
              {(()=>{
                const avl = AVL_STATUS.find(a=>a.id===(d.avlStatus||"미등록"));
                if (!avl || d.avlStatus==="미등록") return null;
                return (
                  <div style={{ textAlign:"right" }}>
                    <span style={{ fontSize:12, background:avl.bg, color:avl.color, padding:"2px 8px", borderRadius:6, fontWeight:700 }}>
                      AVL {avl.id}
                    </span>
                    {d.avlStatus==="등록완료" && d.avlCompletedAt && (
                      <div style={{ fontSize:9, color:C.textDim, marginTop:2 }}>{d.avlCompletedAt} 완료</div>
                    )}
                  </div>
                );
              })()}
            </div>
          </Card>;
        })}
      </div>
    </div>}

    {/* ── 아카이브 ── */}
    {clientTab==="archived" && <div>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20 }}>
        <div>
          <div style={{ fontSize:15, fontWeight:700, color:C.text, marginBottom:2 }}>아카이브된 고객사</div>
          <div style={{ fontSize:12, color:C.textMuted }}>담당자·히스토리·파일 등 모든 데이터 보존 · 복원 시 활성 목록으로 이동</div>
        </div>
        <input value={archSearch} onChange={e=>setAS(e.target.value)} placeholder="검색..." style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"8px 14px", color:C.text, fontSize:13, outline:"none", width:200 }}/>
      </div>

      {(!archivedClients||archivedClients.length===0) && (
        <Card style={{ textAlign:"center", padding:"60px 32px" }}>
          <div style={{ fontSize:36, marginBottom:12 }}>📦</div>
          <div style={{ fontSize:15, fontWeight:700, color:C.text, marginBottom:6 }}>아카이브가 비어 있습니다</div>
          <div style={{ fontSize:13, color:C.textMuted }}>고객사 카드의 📦 버튼을 누르면 여기 보관됩니다</div>
        </Card>
      )}

      <div style={{ display:"grid", gap:12 }}>
        {(archivedClients||[])
          .filter(c => {
            const q = archSearch.toLowerCase();
            return !q || c.name.toLowerCase().includes(q) || (c.owner||"").toLowerCase().includes(q);
          })
          .map(c => {
            const adb   = archivedDb?.[c.id] || {};
            const cOpps = opps.filter(o => o.accountId === c.id);
            return (
              <div key={c.id} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:12, padding:"18px 20px", display:"flex", alignItems:"center", gap:16, opacity:.85 }}>
                <div style={{ width:44, height:44, borderRadius:12, background:C.surfaceUp, display:"flex", alignItems:"center", justifyContent:"center", fontSize:20, fontWeight:900, color:C.textMuted, flexShrink:0 }}>{c.name[0]}</div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:14, fontWeight:700, color:C.text, marginBottom:2 }}>{c.name}</div>
                  <div style={{ fontSize:12, color:C.textMuted, marginBottom:6 }}>{c.industry} · {c.owner} 담당</div>
                  <div style={{ display:"flex", gap:12 }}>
                    {[
                      {label:"담당자",   val:adb.contacts?.length||0},
                      {label:"히스토리", val:adb.history?.length||0},
                      {label:"파일",     val:adb.files?.length||0},
                      {label:"영업기회", val:cOpps.length},
                    ].map(it=>(
                      <span key={it.label} style={{ fontSize:12, color:C.textMuted }}>
                        <strong style={{ color:C.text }}>{it.val}</strong> {it.label}
                      </span>
                    ))}
                  </div>
                </div>
                {c.archivedAt && <div style={{ fontSize:12, color:C.textDim, textAlign:"center", flexShrink:0 }}>
                  <div>아카이브</div><div style={{ fontWeight:600, color:C.textMuted }}>{c.archivedAt}</div>
                </div>}
                <div style={{ display:"flex", gap:8, flexShrink:0 }}>
                  <Btn size="sm" variant="ghost" onClick={()=>{ if(window.confirm(`"${c.name}"을 복원하시겠습니까?`)) onRestoreClient(c, false); }}>↩ 복원</Btn>
                  {isAdmin && <Btn size="sm" variant="danger" onClick={()=>{ if(window.confirm(`⚠️ "${c.name}"을 영구 삭제하시겠습니까?`)) onRestoreClient(c, true); }}>🗑 삭제</Btn>}
                </div>
              </div>
            );
          })}
      </div>
    </div>}

    {modal && <ClientFormModal client={modal==="add"?null:modal} clients={clients} onClose={()=>setModal(null)} onSave={handleSave}/>}
  </div>;
}


// ─── DASHBOARD ────────────────────────────────────────────────────────────────
// ─── 액션 추가/완료 현황 (담당자별) ───────────────────────────
function ActionTracking({ actions }) {
  const [period, setPeriod] = useState("week");
  const now = new Date();
  const range = (() => {
    if (period === "week") {
      const day = now.getDay();
      const mon = new Date(now); mon.setDate(now.getDate() + (day === 0 ? -6 : 1 - day));
      const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
      return { start: localDate(mon), end: localDate(sun), label: `${mon.getMonth()+1}/${mon.getDate()} ~ ${sun.getMonth()+1}/${sun.getDate()}` };
    }
    if (period === "month") {
      const f = new Date(now.getFullYear(), now.getMonth(), 1), l = new Date(now.getFullYear(), now.getMonth()+1, 0);
      return { start: localDate(f), end: localDate(l), label: `${now.getMonth()+1}월` };
    }
    return { start: "0000-00-00", end: "9999-99-99", label: "전체 기간" };
  })();
  const inR = (d) => !!d && d >= range.start && d <= range.end;
  const isAdded = (a) => period === "all" ? true : inR(a.createdAt);
  const isDoneIn = (a) => a.done && (period === "all" ? true : inR(a.completedAt || a.dueDate));
  const t = today();
  // 담당자 이름 정규화: 앞뒤/중복 공백, 보이지 않는 문자, 한글 유니코드 조합 차이를 같은 사람으로 묶음
  const ownerKey = (o) => String(o || "").normalize("NFC").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, " ").trim() || "(미지정)";
  const names = [...new Set(actions.map(a => ownerKey(a.owner)))].sort((a,b)=>a.localeCompare(b,"ko"));
  const rows = names.map(n => {
    const mine = actions.filter(a => ownerKey(a.owner) === n);
    const open = mine.filter(a => !a.done);
    return {
      name: n,
      added: mine.filter(isAdded).length,
      done: mine.filter(isDoneIn).length,
      open: open.length,
      late: open.filter(a => a.dueDate && a.dueDate < t).length,
      rate: mine.length ? Math.round(mine.filter(a=>a.done).length / mine.length * 100) : 0,
    };
  }).sort((a,b) => (b.added + b.done) - (a.added + a.done));
  const sum = (k) => rows.reduce((s,r)=>s+r[k],0);
  const approx = period !== "all" && actions.some(a => a.done && !a.completedAt && inR(a.dueDate));
  const legacy = period !== "all" && actions.some(a => !a.createdAt);
  const th = { fontSize:12, fontWeight:700, color:C.textMuted, padding:"8px 10px", textAlign:"right", borderBottom:`1px solid ${C.border}` };
  const td = { fontSize:14, padding:"10px", textAlign:"right", color:C.text, borderBottom:`1px solid ${C.border}`, fontVariantNumeric:"tabular-nums" };
  return (
    <Card style={{ marginTop:20 }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16, flexWrap:"wrap", gap:10 }}>
        <div>
          <div style={{ fontSize:16, fontWeight:800, color:C.text }}>액션 추가 · 완료 현황</div>
          <div style={{ fontSize:13, color:C.textMuted, marginTop:2 }}>{range.label} 기준 · 담당자별</div>
        </div>
        <div style={{ display:"flex", background:C.surfaceUp, borderRadius:8, border:`1px solid ${C.border}`, overflow:"hidden" }}>
          {[{id:"week",l:"이번 주"},{id:"month",l:"이번 달"},{id:"all",l:"전체"}].map(p=>
            <button key={p.id} onClick={()=>setPeriod(p.id)} style={{ padding:"7px 16px", background:period===p.id?C.accent:"transparent", color:period===p.id?C.btnText:C.textMuted, border:"none", cursor:"pointer", fontSize:13, fontWeight:600, fontFamily:"inherit" }}>{p.l}</button>)}
        </div>
      </div>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:12, marginBottom:16 }}>
        {[
          { l:"추가한 액션", v:sum("added"), c:C.accent },
          { l:"완료(Clear)한 액션", v:sum("done"), c:C.green },
          { l:"진행 중", v:sum("open"), c:C.text },
          { l:"기한 초과", v:sum("late"), c:sum("late")>0?C.red:C.textMuted },
        ].map(k=>(
          <div key={k.l} style={{ background:C.surfaceUp, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 16px" }}>
            <div style={{ fontSize:13, color:C.textMuted, fontWeight:600 }}>{k.l}</div>
            <div style={{ fontSize:28, fontWeight:800, color:k.c, letterSpacing:"-.02em" }}>{k.v}</div>
          </div>
        ))}
      </div>
      {rows.length === 0 ? <div style={{ color:C.textMuted, fontSize:14, padding:"12px 0" }}>등록된 액션이 없습니다</div> : (
        <table style={{ width:"100%", borderCollapse:"collapse" }}>
          <thead><tr>
            <th style={{ ...th, textAlign:"left" }}>담당자</th><th style={th}>추가</th><th style={th}>완료</th><th style={th}>진행 중</th><th style={th}>기한 초과</th><th style={{ ...th, width:"24%" }}>누적 완료율</th>
          </tr></thead>
          <tbody>
            {rows.map(r=>(
              <tr key={r.name}>
                <td style={{ ...td, textAlign:"left", fontWeight:700 }}>{r.name}</td>
                <td style={td}>{r.added}</td>
                <td style={{ ...td, color:C.green, fontWeight:700 }}>{r.done}</td>
                <td style={td}>{r.open}</td>
                <td style={{ ...td, color:r.late>0?C.red:C.textMuted, fontWeight:r.late>0?700:400 }}>{r.late}</td>
                <td style={td}>
                  <div style={{ display:"flex", alignItems:"center", gap:8, justifyContent:"flex-end" }}>
                    <div style={{ flex:1, height:6, background:C.border, borderRadius:3, overflow:"hidden", maxWidth:120 }}><div style={{ width:`${r.rate}%`, height:"100%", background:C.green }}/></div>
                    <span style={{ minWidth:36 }}>{r.rate}%</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {(approx || legacy) && (
        <div style={{ marginTop:12, fontSize:12, color:C.textMuted, lineHeight:1.6 }}>
          ※ 추가 건수는 이 기능 적용 이후 등록된 액션부터 집계됩니다(이전 액션은 '전체'에만 포함).
          {approx && " 완료일이 기록되지 않은 과거 완료 액션은 마감일 기준으로 집계했습니다."}
        </div>
      )}
    </Card>
  );
}

function Dashboard({ opps, devOpps=[], actions, meetings, clients, db, onNavigateToPipeline, onNavigateToClient }) {
  const [dashTab, setDashTab] = useState("overview");

  const activeOpps = opps.filter(o=>o.stage!=="손실"&&o.stage!=="수주확정"); // 진행 중 딜만
  const totalPipe  = activeOpps.reduce((s,o)=>s+o.value,0);
  const weighted   = activeOpps.reduce((s,o)=>s+Math.round(o.value*o.probability/100),0);
  const won        = opps.filter(o=>o.stage==="수주확정");
  const inProgress = activeOpps; // alias
  const pending    = actions.filter(a=>!a.done);
  const late       = pending.filter(a=>isLate(a.dueDate));

  return <div>
    {/* Dashboard sub-tab bar */}
    <div style={{ display:"flex", gap:0, marginBottom:24, borderBottom:`1px solid ${C.border}` }}>
      {[
        { id:"overview", label:"영업 현황" },
        { id:"report",   label:"주간 리포트" },
      ].map(t=>(
        <button key={t.id} onClick={()=>setDashTab(t.id)} style={{
          padding:"10px 22px", background:"none", border:"none", cursor:"pointer", fontFamily:"inherit",
          borderBottom:`2px solid ${dashTab===t.id?C.accent:"transparent"}`, marginBottom:-1,
          color:dashTab===t.id?C.accent:C.textMuted, fontWeight:dashTab===t.id?700:500, fontSize:14,
        }}>{t.label}</button>
      ))}
    </div>

    {/* ── 영업 현황 ── */}
    {dashTab==="overview" && <div>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:12, marginBottom:24 }}>
        {[
          { label:"활성 파이프라인", val:fmt(totalPipe), sub:`${activeOpps.length}개 진행 중 딜`, color:C.accent, icon:"◈",
            tip:"손실·수주확정 제외, 현재 진행 중인 딜의 예상 수주 금액 합계입니다." },
          { label:"가중 예상 매출", val:fmt(weighted),  sub:"확률 반영",                           color:C.purple, icon:"◉",
            tip:"각 딜의 금액 × 성공 확률을 합산한 현실적 기대 매출입니다." },
          { label:"수주 확정",      val:fmt(won.reduce((s,o)=>s+o.value,0)), sub:`${won.length}건 완료`, color:C.green, icon:"◎",
            tip:"수주확정 단계로 이동된 딜의 누적 금액입니다." },
          { label:"진행 중 액션",   val:pending.length, sub:`${late.length}개 기한 초과`,          color:late.length?C.red:C.yellow, icon:"▦",
            tip:`미완료 액션 ${pending.length}개 중 기한이 지난 액션이 ${late.length}개 있습니다.` },
        ].map(m=>(
          <div key={m.label} style={{
            background:C.surface, border:`1px solid ${C.border}`, borderRadius:12,
            padding:"16px 20px", transition:"background .3s",
            borderLeft:`3px solid ${m.color}`,
          }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:10 }}>
              <div style={{ display:"flex", alignItems:"center", gap:5 }}>
                <div style={{ fontSize:13, fontWeight:600, color:C.textMuted }}>{m.label}</div>
                {m.tip && (
                  <Tooltip text={m.tip}>
                    <span style={{ width:15, height:15, borderRadius:"50%", background:C.surfaceUp, border:`1px solid ${C.border}`, display:"inline-flex", alignItems:"center", justifyContent:"center", fontSize:9, fontWeight:700, color:C.textDim, cursor:"default" }}>?</span>
                  </Tooltip>
                )}
              </div>
              <span style={{ fontSize:13, color:m.color, opacity:.6 }}>{m.icon}</span>
            </div>
            <div style={{ fontSize:20, fontWeight:800, color:C.text, letterSpacing:"-.02em", marginBottom:6 }}>{m.val}</div>
            <div style={{ fontSize:12, color:C.textMuted, display:"flex", alignItems:"center", gap:5 }}>
              <span style={{ width:5, height:5, borderRadius:"50%", background:m.color }}/>
              {m.sub}
            </div>
          </div>
        ))}
      </div>
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:20 }}>
        <Card>
          <SL>단계별 파이프라인</SL>
          {STAGES.map(s=>{
            const list=opps.filter(o=>o.stage===s.id);
            if(!list.length)return null;
            return <div key={s.id} style={{ display:"flex", alignItems:"center", gap:12, marginBottom:10 }}>
              <span style={{ width:8, height:8, borderRadius:"50%", background:s.color, flexShrink:0 }}/>
              <span style={{ fontSize:13, color:C.text, flex:1 }}>{s.label}</span>
              <span style={{ fontSize:12, color:C.textMuted }}>{list.length}건</span>
              <span style={{ fontSize:13, fontWeight:700, color:s.color }}>{fmt(list.reduce((x,o)=>x+o.value,0))}</span>
            </div>;
          })}
        </Card>
        <Card>
          <SL>기한 임박 액션</SL>
          {pending.slice(0,5).map(a=>{
            const opp=opps.find(o=>o.id===a.oppId)||{};
            const cl=clients.find(c=>c.id===a.clientId)||{};
            const ov=isLate(a.dueDate);
            return <div key={a.id} style={{ display:"flex", gap:10, marginBottom:12, paddingBottom:12, borderBottom:`1px solid ${C.border}` }}>
              <span style={{ width:6, height:6, borderRadius:"50%", background:PRI_CFG[a.priority], marginTop:5, flexShrink:0 }}/>
              <div style={{ flex:1 }}><div style={{ fontSize:15, fontWeight:600, color:C.text }}>{a.title}</div><div style={{ fontSize:13, color:C.textMuted }}>{cl.name||opp.name} · {a.owner}</div></div>
              <span style={{ fontSize:12, color:ov?C.red:C.textMuted, fontWeight:ov?700:400 }}>{ov?"⚠ ":""}{a.dueDate}</span>
            </div>;
          })}
          {pending.length===0&&<div style={{ color:C.textMuted, fontSize:13 }}>모든 액션 완료 ✓</div>}
        </Card>
      </div>
      <ActionTracking actions={actions}/>
    </div>}

    {/* ── 주간 리포트 ── */}
    {dashTab==="report" && <WeeklyReport opps={opps} devOpps={devOpps} actions={actions} meetings={meetings} clients={clients} db={db} onNavigateToPipeline={onNavigateToPipeline} onNavigateToClient={onNavigateToClient}/>}
  </div>;
}

// ─── MEETINGS ─────────────────────────────────────────────────────────────────
function MeetingForm({ meeting, onSave, onClose }) {
  const blank={weekOf:today(),title:"주간 영업 회의",attendees:"",agenda:"",notes:"",decisions:"",nextWeekFocus:""};
  const toF=m=>m?{...m,attendees:m.attendees.join(", "),decisions:m.decisions.join("\n")}:blank;
  const [f,sF]=useState(toF(meeting)); const s=k=>v=>sF(p=>({...p,[k]:v}));
  return <Modal title={meeting?"회의록 수정":"새 회의록"} onClose={onClose}>
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
      <Inp label="주차 날짜" type="date" value={f.weekOf} onChange={s("weekOf")}/><Inp label="제목" value={f.title} onChange={s("title")}/>
      <div style={{ gridColumn:"1/-1" }}><Inp label="참석자 (쉼표 구분)" value={f.attendees} onChange={s("attendees")}/></div>
      <div style={{ gridColumn:"1/-1" }}><Inp label="아젠다" value={f.agenda} onChange={s("agenda")} multiline/></div>
      <div style={{ gridColumn:"1/-1" }}><Inp label="회의 내용" value={f.notes} onChange={s("notes")} multiline/></div>
      <div style={{ gridColumn:"1/-1" }}><Inp label="결정 사항 (줄바꿈)" value={f.decisions} onChange={s("decisions")} multiline/></div>
      <div style={{ gridColumn:"1/-1" }}><Inp label="다음 주 포커스" value={f.nextWeekFocus} onChange={s("nextWeekFocus")} multiline/></div>
    </div>
    <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}>
      <Btn variant="ghost" onClick={onClose}>{"취소"}</Btn>
      <Btn onClick={()=>onSave({...f,id:meeting?.id||uid(),attendees:f.attendees.split(",").map(x=>x.trim()).filter(Boolean),decisions:f.decisions.split("\n").map(x=>x.trim()).filter(Boolean)})}>{"저장"}</Btn>
    </div>
  </Modal>;
}

function Meetings({ meetings, onUpdate }) {
  const [modal,sM]=useState(null);const [exp,sE]=useState(null);
  return <div>
    <div style={{ display:"flex", justifyContent:"space-between", marginBottom:20 }}><span style={{ fontSize:13, color:C.textMuted }}>{meetings.length}개 회의록</span><Btn onClick={()=>sM("add")}>+ 회의록 작성</Btn></div>
    <div style={{ display:"grid", gap:12 }}>
      {[...meetings].sort((a,b)=>b.weekOf.localeCompare(a.weekOf)).map(m=><Card key={m.id}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start" }}>
          <div style={{ flex:1 }}>
            <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:6 }}><span style={{ background:C.accentSoft, color:C.accent, borderRadius:6, padding:"2px 10px", fontSize:12, fontWeight:700 }}>{m.weekOf}</span><span style={{ fontSize:15, fontWeight:700, color:C.text }}>{m.title}</span></div>
            <div style={{ fontSize:12, color:C.textMuted, marginBottom:exp!==m.id?6:0 }}>참석: {m.attendees.join(", ")}</div>
            {exp!==m.id&&<div style={{ fontSize:13, color:C.textMuted, overflow:"hidden", whiteSpace:"nowrap", textOverflow:"ellipsis", maxWidth:600 }}>{m.agenda}</div>}
          </div>
          <div style={{ display:"flex", gap:8 }}><Btn size="sm" variant="ghost" onClick={()=>sM(m)}>{"수정"}</Btn><Btn size="sm" variant="ghost" onClick={()=>sE(exp===m.id?null:m.id)}>{exp===m.id?"접기":"보기"}</Btn></div>
        </div>
        {exp===m.id&&<div style={{ marginTop:18, borderTop:`1px solid ${C.border}`, paddingTop:18 }}>
          {[["아젠다",m.agenda],["회의 내용",m.notes]].map(([l,v])=><div key={l} style={{ marginBottom:12 }}><SL>{l}</SL><div style={{ fontSize:13, color:C.text, lineHeight:1.6 }}>{v}</div></div>)}
          {m.decisions.length>0&&<div style={{ marginBottom:12 }}><SL>결정 사항</SL>{m.decisions.map((d,i)=><div key={i} style={{ display:"flex", gap:8, marginBottom:5 }}><span style={{ color:C.green, fontWeight:700 }}>✓</span><span style={{ fontSize:13, color:C.text }}>{d}</span></div>)}</div>}
          <div style={{ background:C.accentSoft, borderRadius:8, padding:"12px 16px", border:`1px solid ${C.accentGlow}` }}><SL>다음 주 포커스</SL><div style={{ fontSize:13, color:C.text }}>{m.nextWeekFocus}</div></div>
        </div>}
      </Card>)}
    </div>
    {(modal==="add"||(modal&&modal.id))&&<MeetingForm meeting={modal==="add"?null:modal} onClose={()=>sM(null)} onSave={data=>{onUpdate(prev=>modal==="add"?[...prev,data]:prev.map(m=>m.id===data.id?data:m));sM(null);}}/>}
  </div>;
}

// ─── ACTIONS ──────────────────────────────────────────────────────────────────

// ── 액션 업무 유형 + 자동 분류 ──
const ACTION_CATEGORIES = [
  { id:"quote",    label:"견적/제안서",   icon:"📄", color:"#2563EB" },
  { id:"sample",   label:"샘플/시험",     icon:"🧪", color:"#0891B2" },
  { id:"meeting",  label:"고객 미팅/방문", icon:"🤝", color:"#16A34A" },
  { id:"tech",     label:"기술검토/자료",  icon:"🔧", color:"#7C3AED" },
  { id:"contract", label:"계약/PO",       icon:"📝", color:"#D97706" },
  { id:"internal", label:"내부 협의/보고", icon:"🏢", color:"#DB2777" },
  { id:"etc",      label:"기타",          icon:"📌", color:"#6B7280" },
];
const ACTION_CAT_MAP = Object.fromEntries(ACTION_CATEGORIES.map(c=>[c.id,c]));
// 제목 키워드로 유형 추정 — 위에서부터 먼저 맞는 규칙 적용, 없으면 기타
const ACTION_CAT_RULES = [
  ["internal", /내부|보고|승인|품의|결재|협의|공유|인수인계|배정/],
  ["contract", /계약|발주|법무|납기|납품|(?<![A-Za-z])(PO|NDA|MOU)(?![a-z])/],
  ["meeting",  /미팅|방문|면담|출장|통화|전화|화상|발표|킥오프|로드쇼|식사|안부|연락|회의/],
  ["quote",    /견적|제안|입찰|가격|단가|(?<![A-Za-z])(RFQ|Quot|Proposal|Bid)/i],
  ["sample",   /샘플|시험|테스트|시료|시생산|평가|인증|(?<![A-Za-z])Test/i],
  ["tech",     /기술|스펙|사양|도면|자료|검토|분석|조사|파악|Q&A|ROI|설계|Spec/i],
];
const guessActionCategory = (title) => {
  const t = String(title||"");
  for (const [id, re] of ACTION_CAT_RULES) if (re.test(t)) return id;
  return "etc";
};
const actionCat = (a) => ACTION_CAT_MAP[a?.category] || ACTION_CAT_MAP[guessActionCategory(a?.title)];

// ── 액션 템플릿 데이터 ──
const ACTION_TEMPLATES = [
  {
    id:"t1", name:"리드 → 초기접촉", stage:"리드", color:C.textMuted,
    actions:[
      { title:"고객사 기본 정보 조사 및 Pain Point 분석",  priority:"높음", dayOffset:1 },
      { title:"결정권자 및 이해관계자 파악",               priority:"높음", dayOffset:2 },
      { title:"초기 미팅 일정 요청",                       priority:"높음", dayOffset:3 },
    ]
  },
  {
    id:"t2", name:"제안 준비", stage:"니즈파악", color:C.accent,
    actions:[
      { title:"고객 니즈 맞춤형 제안서 작성",              priority:"높음", dayOffset:3 },
      { title:"ROI 및 비즈니스 임팩트 수치화",             priority:"높음", dayOffset:4 },
      { title:"제안 발표 일정 확보",                       priority:"중간", dayOffset:2 },
      { title:"Q&A 시나리오 및 대응 자료 준비",            priority:"중간", dayOffset:5 },
    ]
  },
  {
    id:"t3", name:"협상 클로징", stage:"협상", color:"#A78BFA",
    actions:[
      { title:"최종 계약 조건 정리 및 내부 승인 요청",     priority:"높음", dayOffset:2 },
      { title:"계약서 초안 검토 및 수정 사항 반영",        priority:"높음", dayOffset:3 },
      { title:"법무팀 계약서 최종 검토 요청",              priority:"높음", dayOffset:4 },
      { title:"계약 체결 일정 확정",                       priority:"높음", dayOffset:5 },
    ]
  },
  {
    id:"t4", name:"계약 후 온보딩", stage:"수주확정", color:C.green,
    actions:[
      { title:"킥오프 미팅 일정 수립 및 아젠다 준비",      priority:"높음", dayOffset:3 },
      { title:"온보딩 담당자 배정 및 인수인계",            priority:"높음", dayOffset:5 },
      { title:"고객 성공 지표(KPI) 합의",                  priority:"중간", dayOffset:7 },
      { title:"첫 납품/서비스 일정 확인",                  priority:"중간", dayOffset:10 },
    ]
  },
  {
    id:"t5", name:"주간 follow-up", stage:"전체", color:C.yellow,
    actions:[
      { title:"고객사 최근 동향 체크 및 뉴스 모니터링",    priority:"낮음", dayOffset:1 },
      { title:"담당자 안부 연락 (전화/이메일)",            priority:"중간", dayOffset:2 },
      { title:"미팅 내용 정리 및 다음 액션 확인",          priority:"높음", dayOffset:1 },
    ]
  },
];

function TemplateModal({ opps, clients, onSave, onClose }) {
  const [selTmpl, setSelTmpl] = useState(null);
  const [selOpp,  setSelOpp]  = useState(opps[0]?.id || "");
  const [owner,   setOwner]   = useState("");
  const [baseDate,setBase]    = useState(today());

  const addDays = (d, n) => {
    const dt = new Date(d); dt.setDate(dt.getDate() + n);
    return dt.toISOString().split("T")[0];
  };

  const handleApply = () => {
    if (!selTmpl || !selOpp) return;
    const opp = opps.find(o => o.id === selOpp);
    const newActions = selTmpl.actions.map(a => ({
      id: uid(), oppId: selOpp,
      clientId: opp?.accountId || "",
      title: a.title, owner, priority: a.priority, category: a.category || guessActionCategory(a.title),
      dueDate: addDays(baseDate, a.dayOffset), done: false,
    }));
    onSave(newActions);
    onClose();
  };

  return <Modal title="액션 템플릿 적용" onClose={onClose}>
    {/* Template list */}
    <SL>템플릿 선택</SL>
    <div style={{ display:"grid", gap:8, marginBottom:20 }}>
      {ACTION_TEMPLATES.map(t => (
        <div key={t.id} role="button" tabIndex={0} onClick={() => setSelTmpl(t)} style={{ display:"flex", alignItems:"flex-start", gap:12, padding:"12px 14px", background:selTmpl?.id===t.id ? `${t.color}12` : C.surfaceUp, border:`1.5px solid ${selTmpl?.id===t.id ? t.color : C.border}`, borderRadius:10, cursor:"pointer", transition:"all .15s" }}>
          <div style={{ width:8, height:8, borderRadius:"50%", background:t.color, flexShrink:0, marginTop:4 }}/>
          <div style={{ flex:1 }}>
            <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:4 }}>
              <span style={{ fontSize:13, fontWeight:700, color:C.text }}>{t.name}</span>
              <span style={{ fontSize:12, background:`${t.color}18`, color:t.color, padding:"1px 8px", borderRadius:10, fontWeight:700 }}>{t.actions.length}개 액션</span>
            </div>
            <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
              {t.actions.map((a,i) => (
                <span key={i} style={{ fontSize:12, color:C.textMuted }}>• {a.title}</span>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>

    {selTmpl && <>
      <div style={{ background:C.accentSoft, border:`1px solid ${C.accentGlow}`, borderRadius:8, padding:"10px 14px", marginBottom:16 }}>
        <div style={{ fontSize:12, color:C.accent, fontWeight:700, marginBottom:6 }}>선택된 템플릿: {selTmpl.name}</div>
        {selTmpl.actions.map((a,i) => (
          <div key={i} style={{ fontSize:12, color:C.text, marginBottom:3 }}>
            <span style={{ color:PRI_CFG[a.priority], fontWeight:700 }}>●</span> {a.title}
            <span style={{ color:C.textMuted }}> (+{a.dayOffset}일)</span>
          </div>
        ))}
      </div>

      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
        <div style={{ marginBottom:16 }}>
          <label style={{ display:"block", fontSize:12, color:C.textMuted, marginBottom:6, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase" }}>영업기회</label>
          <select value={selOpp} onChange={e=>setSelOpp(e.target.value)} style={{ width:"100%", background:C.inputBg, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 14px", color:C.text, fontSize:14, outline:"none" }}>
            {opps.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </div>
        <OwnerSelect value={owner} onChange={setOwner}/>
        <Inp label="시작일 (기준일)" type="date" value={baseDate} onChange={setBase}/>
      </div>
    </>}

    <div style={{ display:"flex", justifyContent:"flex-end", gap:10, marginTop:8 }}>
      <Btn variant="ghost" onClick={onClose}>{"취소"}</Btn>
      <Btn onClick={handleApply} style={{ opacity: selTmpl&&selOpp ? 1 : .5 }}>적용 ({selTmpl?.actions.length||0}개 액션 생성)</Btn>
    </div>
  </Modal>;
}

function ActionForm({ action, clients, opps, onSave, onClose, defaultOppId }) {
  const safeOpps = opps||[];
  const initOppId = defaultOppId || action?.oppId || safeOpps[0]?.id || "";
  const [f,sF] = useState(action
    ? {...action, oppId: action.oppId||initOppId}
    : { title:"", oppId:initOppId, clientId:"", owner:"", dueDate:"", priority:"중간", done:false, note:"", category:"" }
  );
  const [catTouched, setCatTouched] = useState(!!action?.category);
  const s = k => v => sF(p=>({...p,[k]:v}));
  const setTitle = v => sF(p=>({ ...p, title:v, category: catTouched ? p.category : (v.trim() ? guessActionCategory(v) : "") }));

  return <Modal title={action?"액션 수정":"액션 추가"} onClose={onClose}>
    <Inp label="액션 내용" value={f.title} onChange={setTitle} placeholder="예: 견적서 제출, 기술 자료 발송"/>
    {!defaultOppId && safeOpps.length > 0 && (
      <Sel label="영업기회" value={f.oppId}
        onChange={v=>sF(p=>({...p, oppId:v, clientId:safeOpps.find(o=>o.id===v)?.accountId||""}))}
        options={[{value:"",label:"— 선택 —"}, ...safeOpps.map(o=>({value:o.id,label:o.name}))]}
      />
    )}
    <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
      <OwnerSelect value={f.owner} onChange={s("owner")}/>
      <Inp label="마감일" type="date" value={f.dueDate} onChange={s("dueDate")}/>
      <Sel label="우선순위" value={f.priority} onChange={s("priority")} options={["높음","중간","낮음"]}/>
      <Sel label={catTouched ? "업무 유형" : "업무 유형 (제목 기반 자동 분류)"} value={f.category||guessActionCategory(f.title)}
        onChange={v=>{ setCatTouched(true); sF(p=>({...p, category:v})); }}
        options={ACTION_CATEGORIES.map(c=>({value:c.id,label:`${c.icon} ${c.label}`}))}
      />
    </div>
    <Inp label="진행 메모 (선택)" value={f.note||""} onChange={s("note")} multiline placeholder="진행 상황, 참고사항 등"/>
    <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}>
      <Btn variant="ghost" onClick={onClose}>취소</Btn>
      <Btn onClick={()=>{ if(!f.title.trim()) return; onSave({...f, category: f.category||guessActionCategory(f.title), id:action?.id||uid()}); }}>저장</Btn>
    </div>
  </Modal>;
}

function Actions({ actions, clients, opps, onUpdate, onUpdateOpps, onNavigateToPipeline }) {
  const [modal,    sM]  = useState(null);
  const [tmplModal,sTM] = useState(false);
  const [filter,   sF]  = useState("전체");
  const [dateFilter,sDF]= useState("전체"); // 전체|오늘|이번주|기한초과
  const [ownerF,   sOF] = useState("전체");
  const [catF,     sCF] = useState("전체");

  const owners = ["전체",...new Set(actions.map(a=>a.owner).filter(Boolean))];

  // 기존 액션(유형 미저장)을 제목 기반으로 일괄 분류
  const backfillCats = () => {
    const targets = actions.filter(a => !a.category);
    if (targets.length === 0) { window.alert("이미 모든 액션에 업무 유형이 지정되어 있습니다."); return; }
    const cnt = {};
    targets.forEach(a => { const id = guessActionCategory(a.title); cnt[id] = (cnt[id]||0) + 1; });
    const summary = ACTION_CATEGORIES.filter(c=>cnt[c.id]).map(c=>`${c.icon} ${c.label}: ${cnt[c.id]}건`).join("\n");
    if (!window.confirm(`업무 유형이 없는 액션 ${targets.length}건을 제목 기준으로 자동 분류합니다.\n\n${summary}\n\n판단이 안 되는 항목은 '기타'로 지정됩니다. 진행할까요?`)) return;
    onUpdate(prev => prev.map(a => a.category ? a : { ...a, category: guessActionCategory(a.title) }));
  };

  const todayStr   = today();
  const weekEnd    = (() => { const d = new Date(); d.setDate(d.getDate() + (7 - d.getDay())); return localDate(d); })();

  // Auto-log to opp activities when completing an action
  const tog = (id) => {
    const action = actions.find(a => a.id === id);
    if (!action) return;
    const completing = !action.done; // true = about to mark done

    // Update actions state
    onUpdate(prev => prev.map(a => a.id === id ? {...a, done: !a.done} : a));

    // If completing → log to opp activities
    if (completing && action.oppId && onUpdateOpps) {
      const logEntry = {
        id: uid(),
        date: todayStr,
        type: "액션완료",
        content: `[액션 완료] ${action.title}${action.note ? ` — ${action.note}` : ""}`,
        by: action.owner || "—",
      };
      onUpdateOpps(prev => prev.map(o =>
        o.id === action.oppId
          ? { ...o, activities: [logEntry, ...(o.activities || [])] }
          : o
      ));
    }
  };

  const del = id => onUpdate(prev => prev.filter(a => a.id !== id));

  const applyTemplate = (newActions) => {
    onUpdate(prev => [...prev, ...newActions]);
  };

  // Filtering
  const list = actions
    .filter(a => filter==="전체" ? true : filter==="완료" ? a.done : !a.done)
    .filter(a => {
      if (dateFilter==="오늘")    return !a.done && a.dueDate === todayStr;
      if (dateFilter==="이번주")  return !a.done && a.dueDate >= todayStr && a.dueDate <= weekEnd;
      if (dateFilter==="기한초과") return !a.done && a.dueDate && a.dueDate < todayStr;
      return true;
    })
    .filter(a => ownerF==="전체" ? true : a.owner===ownerF);
  const catCount = {};
  list.forEach(a => { const id = actionCat(a).id; catCount[id] = (catCount[id]||0) + 1; });
  const listSorted = list
    .filter(a => catF==="전체" ? true : actionCat(a).id===catF)
    .sort((a,b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (isLate(a.dueDate) && !isLate(b.dueDate)) return -1;
      if (!isLate(a.dueDate) && isLate(b.dueDate)) return 1;
      return ({높음:0,중간:1,낮음:2}[a.priority]||0) - ({높음:0,중간:1,낮음:2}[b.priority]||0);
    });

  // Stats
  const lateCount  = actions.filter(a=>!a.done&&isLate(a.dueDate)).length;
  const todayCount = actions.filter(a=>!a.done&&a.dueDate===todayStr).length;
  const doneCount  = actions.filter(a=>a.done).length;

  return <div>
    {/* Stats strip */}
    <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:12, marginBottom:20 }}>
      {[
        { label:"전체 진행중",  val:actions.filter(a=>!a.done).length, color:C.accent  },
        { label:"오늘 마감",    val:todayCount,  color:todayCount>0?C.yellow:C.textMuted },
        { label:"기한 초과",    val:lateCount,   color:lateCount>0?C.red:C.textMuted    },
        { label:"완료",         val:doneCount,   color:C.green                           },
      ].map(s=>(
        <div key={s.label} role="button" tabIndex={0} onClick={()=>{ if(s.label==="오늘 마감"){sDF("오늘");sF("진행중");} else if(s.label==="기한 초과"){sDF("기한초과");sF("진행중");} else if(s.label==="완료"){sF("완료");sDF("전체");} else {sF("진행중");sDF("전체");} }} style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, padding:"12px 16px", cursor:"pointer", transition:"border-color .15s" }}>
          <div style={{ fontSize:12, color:C.textMuted, fontWeight:600, letterSpacing:".07em", textTransform:"uppercase", marginBottom:6 }}>{s.label}</div>
          <div style={{ fontSize:24, fontWeight:900, color:s.color }}>{s.val}</div>
        </div>
      ))}
    </div>

    {/* Controls */}
    <div style={{ display:"flex", justifyContent:"space-between", marginBottom:16, flexWrap:"wrap", gap:10 }}>
      <div style={{ display:"flex", gap:6, flexWrap:"wrap", alignItems:"center" }}>
        {/* Status filter */}
        {["전체","진행중","완료"].map(s=>(
          <button key={s} onClick={()=>{sF(s);if(s!=="진행중")sDF("전체");}} style={{ padding:"5px 12px", borderRadius:20, border:`1px solid ${filter===s?C.accent:C.border}`, background:filter===s?C.accentSoft:"transparent", color:filter===s?C.accent:C.textMuted, fontSize:12, cursor:"pointer", fontWeight:600 }}>{s}</button>
        ))}
        <span style={{ width:1, height:20, background:C.border }}/>
        {/* Date quick filter */}
        {[
          { id:"전체", label:"전체 날짜" },
          { id:"오늘", label:"오늘" },
          { id:"이번주", label:"이번 주" },
          { id:"기한초과", label:"⚠ 기한 초과" },
        ].map(d=>(
          <button key={d.id} onClick={()=>{sDF(d.id);if(d.id!=="전체")sF("진행중");}} style={{ padding:"5px 12px", borderRadius:20, border:`1px solid ${dateFilter===d.id?(d.id==="기한초과"?C.red:C.accent):C.border}`, background:dateFilter===d.id?(d.id==="기한초과"?C.redSoft:C.accentSoft):"transparent", color:dateFilter===d.id?(d.id==="기한초과"?C.red:C.accent):C.textMuted, fontSize:12, cursor:"pointer", fontWeight:600 }}>{d.label}</button>
        ))}
        <span style={{ width:1, height:20, background:C.border }}/>
        {/* Owner filter */}
        {owners.map(o=>(
          <button key={o} onClick={()=>sOF(o)} style={{ padding:"5px 12px", borderRadius:20, border:`1px solid ${ownerF===o?C.accent:C.border}`, background:ownerF===o?C.accentSoft:"transparent", color:ownerF===o?C.accent:C.textMuted, fontSize:12, cursor:"pointer", fontWeight:600 }}>{o}</button>
        ))}
      </div>
      <div style={{ display:"flex", gap:8 }}>
        <Btn variant="ghost" onClick={backfillCats}>🏷 유형 자동 분류</Btn>
        <Btn variant="ghost" onClick={()=>sTM(true)}>📋 템플릿 적용</Btn>
        <Btn onClick={()=>sM("add")}>{"+ 액션 추가"}</Btn>
      </div>
    </div>

    {/* 업무 유형 필터 */}
    <div style={{ display:"flex", gap:6, flexWrap:"wrap", marginBottom:14 }}>
      {[{id:"전체",label:"전체 유형",icon:"",color:C.accent}, ...ACTION_CATEGORIES].map(c=>{
        const n = c.id==="전체" ? list.length : (catCount[c.id]||0);
        const on = catF===c.id;
        return <button key={c.id} onClick={()=>sCF(c.id)} style={{ padding:"5px 12px", borderRadius:20, fontSize:13, fontWeight:on?700:500, cursor:"pointer", fontFamily:"inherit", border:`1px solid ${on?c.color:C.border}`, background:on?`${c.color}20`:"transparent", color:on?c.color:C.textMuted, opacity:n===0&&!on?.55:1 }}>
          {c.icon} {c.label} <span style={{ fontWeight:800 }}>{n}</span>
        </button>;
      })}
    </div>

    {/* Action list */}
    <div style={{ display:"grid", gap:8 }}>
      {listSorted.map(a=>{
        const opp = opps.find(o=>o.id===a.oppId)||{};
        const cat = actionCat(a);
        const aCl = clients.find(c=>String(c.id)===String(opp.accountId))||{};
        const ov  = !a.done && isLate(a.dueDate);
        const isToday = !a.done && a.dueDate === todayStr;
        return <Card key={a.id} style={{ padding:"13px 18px", opacity:a.done?.55:1 }}>
          <div style={{ display:"flex", alignItems:"center", gap:14 }}>
            {/* Checkbox */}
            <button onClick={()=>tog(a.id)} style={{ width:22, height:22, borderRadius:6, border:`2px solid ${a.done?C.green:ov?C.red:C.border}`, background:a.done?C.green:"transparent", cursor:"pointer", flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center", color:"#fff", fontSize:12 }}>{a.done?"✓":""}</button>

            {/* Title + sub */}
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontSize:14, color:a.done?C.textMuted:C.text, textDecoration:a.done?"line-through":"none", marginBottom:2 }}>{a.title}</div>
              <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                <span style={{ fontSize:12, fontWeight:700, color:cat.color, background:`${cat.color}18`, padding:"1px 9px", borderRadius:6 }}>{cat.icon} {cat.label}</span>
                <span style={{ fontSize:13, fontWeight:700, color:C.text, background:C.surfaceUp, border:`1px solid ${C.border}`, padding:"1px 9px", borderRadius:6 }}>🏢 {aCl.name||"고객사 미지정"}</span>
                {opp.id
                  ? <button onClick={()=>onNavigateToPipeline&&onNavigateToPipeline(opp)} style={{ background:"none", border:"none", padding:0, cursor:"pointer", fontFamily:"inherit", fontSize:13, color:C.accent, textDecoration:"underline", textUnderlineOffset:2 }}>{opp.name}</button>
                  : <span style={{ fontSize:13, color:C.textMuted }}>파이프라인 미연결</span>}
                {a.owner && <span style={{ fontSize:13, color:C.textMuted }}>· {a.owner}</span>}
                {a.done && <span style={{ fontSize:12, background:C.greenSoft, color:C.green, padding:"1px 7px", borderRadius:10, fontWeight:700 }}>완료 → 활동 자동 기록됨</span>}
              </div>
              {/* Progress note */}
              {a.note && !a.done && <div style={{ fontSize:12, color:C.textMuted, marginTop:4, padding:"4px 8px", background:C.surfaceUp, borderRadius:6 }}>📝 {a.note}</div>}
            </div>

            {/* Priority */}
            <span style={{ fontSize:12, background:`${PRI_CFG[a.priority]}20`, color:PRI_CFG[a.priority], padding:"2px 9px", borderRadius:6, fontWeight:700, flexShrink:0 }}>{a.priority}</span>

            {/* Due date */}
            <span style={{ fontSize:12, color:ov?C.red:isToday?C.yellow:C.textMuted, fontWeight:ov||isToday?700:400, whiteSpace:"nowrap" }}>
              {ov?"⚠ ":isToday?"🔔 ":""}{a.dueDate||"기한 없음"}
            </span>

            {/* Actions */}
            <div style={{ display:"flex", gap:6, flexShrink:0 }}>
              <Btn size="sm" variant="ghost" onClick={()=>sM(a)}>{"수정"}</Btn>
              <Btn size="sm" variant="danger" onClick={()=>{ if(window.confirm(`액션 "${a.title}"을 삭제하시겠습니까?`)) del(a.id); }}>삭제</Btn>
            </div>
          </div>
        </Card>;
      })}
      {list.length===0 && (
        <div style={{ textAlign:"center", padding:"56px 0", color:C.textMuted }}>
          <div style={{ fontSize:32, marginBottom:12 }}>✓</div>
          <div style={{ fontSize:14, fontWeight:600, color:C.text, marginBottom:4 }}>해당하는 액션이 없습니다</div>
          <div style={{ fontSize:12, color:C.textMuted }}>필터를 바꾸거나 새 액션을 추가해보세요</div>
        </div>
      )}
    </div>

    {/* Modals */}
    {tmplModal && <TemplateModal opps={opps} clients={clients} onSave={applyTemplate} onClose={()=>sTM(false)}/>}
    {(modal==="add"||(modal&&modal.id)) && <ActionForm
      action={modal==="add"?null:modal}
      clients={clients||[]}
      opps={opps||[]}
      onClose={()=>sM(null)}
      onSave={data=>{ onUpdate(prev=>modal==="add"?[...prev,{...data,id:data.id||uid()}]:prev.map(a=>a.id===data.id?data:a)); sM(null); }}
    />}
  </div>;
}

// ─── WEEKLY REPORT ────────────────────────────────────────────────────────────
function WeeklyReport({ opps, devOpps=[], actions, meetings, clients, db, onNavigateToPipeline, onNavigateToClient }) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [buFilter,   setBU]         = useState("전체"); // 사업부 필터
  const [rtab, setRtab] = useState("pipeline");

  // Week range helper
  const getWeekRange = (offset = 0) => {
    const now = new Date();
    const day = now.getDay();
    const diffToMon = (day === 0 ? -6 : 1 - day) + offset * 7;
    const mon = new Date(now); mon.setDate(now.getDate() + diffToMon);
    const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
    const fmt2 = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const fmtKo = d => `${d.getMonth()+1}월 ${d.getDate()}일`;
    return { start: fmt2(mon), end: fmt2(sun), label: `${fmtKo(mon)} ~ ${fmtKo(sun)}` };
  };

  const week = getWeekRange(weekOffset);

  // 사업부 필터 적용된 opps
  const filteredOpps = buFilter === "전체" ? opps : opps.filter(o => o.businessUnit === buFilter);

  // Build snapshot data for the AI
  const buildSnapshot = () => {
    const activeOpps   = filteredOpps.filter(o => o.stage !== "손실");
    const wonOpps      = filteredOpps.filter(o => o.stage === "수주확정");
    const lostOpps     = filteredOpps.filter(o => o.stage === "손실");
    const totalPipe    = activeOpps.reduce((s,o) => s + o.value, 0);
    const weighted     = activeOpps.reduce((s,o) => s + Math.round(o.value * o.probability / 100), 0);
    // 액션도 filteredOpps 기준으로 필터
    const oppIds       = new Set(filteredOpps.map(o=>o.id));
    const filteredActs = actions.filter(a => !a.oppId || oppIds.has(a.oppId));
    const pendingActs  = filteredActs.filter(a => !a.done);
    const doneActs     = filteredActs.filter(a => a.done);
    const lateActs     = pendingActs.filter(a => a.dueDate && a.dueDate < today()); // 대시보드와 동일: 오늘 기준
    const weekActs     = pendingActs.filter(a => a.dueDate >= week.start && a.dueDate <= week.end);
    const lastMeeting  = [...meetings].sort((a,b) => b.weekOf.localeCompare(a.weekOf))[0];

    const oppsSummary = activeOpps.map(o => {
      const cl = clients.find(c => c.id === o.accountId) || {};
      return `- ${o.name} (${cl.name||""}) | 단계:${o.stage} | ${fmt(o.value)} | 확률:${o.probability}% | 다음:${o.nextStep||"없음"} (${o.nextStepDate||""}) | 담당:${o.owner}`;
    }).join('\n');

    const actsSummary = pendingActs.map(a => {
      const o = opps.find(x => x.id === a.oppId) || {};
      return `- ${a.title} | ${o.name||""} | ${a.owner} | 마감:${a.dueDate} | 우선순위:${a.priority}${a.dueDate < week.start ? ' ⚠기한초과' : ''}`;
    }).join('\n');

    return {
      weekLabel: week.label,
      totalPipe: fmt(totalPipe),
      weighted: fmt(weighted),
      wonCount: wonOpps.length,
      wonValue: fmt(wonOpps.reduce((s,o)=>s+o.value,0)),
      lostCount: lostOpps.length,
      activeCount: activeOpps.length,
      pendingActCount: pendingActs.length,
      doneActCount: doneActs.length,
      lateActCount: lateActs.length,
      weekActCount: weekActs.length,
      oppsSummary,
      actsSummary,
      lastMeetingFocus: lastMeeting?.nextWeekFocus || "없음",
      lastMeetingDecisions: lastMeeting?.decisions?.join(', ') || "없음",
    };
  };

  return <div>
    {/* Header */}
    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:16 }}>
      <div>
        <h2 style={{ margin:0, fontSize:20, fontWeight:800, color:C.text }}>주간 영업 리포트</h2>
        <p style={{ margin:"4px 0 0", fontSize:13, color:C.textMuted }}>금주/전주 영업 현황과 Follow-up 대상을 한눈에 정리합니다</p>
      </div>
      <div style={{ display:"flex", gap:10, alignItems:"center" }}>
        {/* Week navigator */}
        <div style={{ display:"flex", alignItems:"center", gap:8, background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, padding:"6px 14px" }}>
          <button onClick={()=>setWeekOffset(w=>w-1)} style={{ background:"none", border:"none", cursor:"pointer", color:C.textMuted, fontSize:16, padding:"0 4px" }}>‹</button>
          <span style={{ fontSize:13, color:C.text, fontWeight:600, minWidth:140, textAlign:"center" }}>{week.label}</span>
          <button onClick={()=>setWeekOffset(w=>w+1)} style={{ background:"none", border:"none", cursor:"pointer", color:C.textMuted, fontSize:16, padding:"0 4px" }}>›</button>
        </div>
      </div>
    </div>

    {/* 사업부 필터 */}
    <div style={{ display:"flex", gap:8, alignItems:"center", marginBottom:20, padding:"10px 14px", background:C.surfaceUp, borderRadius:10, border:`1px solid ${C.border}` }}>
      <span style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase", marginRight:4 }}>사업부</span>
      {[{ id:"전체", color:C.accent }, ...BUSINESS_UNITS].map(bu=>{
        const isSelected = buFilter === bu.id;
        const color = bu.color || C.accent;
        return (
          <button key={bu.id} onClick={()=>setBU(bu.id)} style={{
            padding:"5px 14px", borderRadius:20, border:`1.5px solid ${isSelected?color:C.border}`,
            background: isSelected ? `${color}12` : "transparent",
            color: isSelected ? color : C.textMuted,
            fontSize:12, fontWeight:isSelected?700:500, cursor:"pointer", transition:"all .15s",
          }}>
            {bu.id === "전체" ? "전체" : bu.id}
          </button>
        );
      })}
      {buFilter !== "전체" && (
        <span style={{ marginLeft:"auto", fontSize:12, color:C.textMuted }}>
          {filteredOpps.filter(o=>o.stage!=="손실").length}개 딜 표시 중
        </span>
      )}
    </div>

    {/* Snapshot cards */}
    <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:14, marginBottom:28 }}>
      {(() => {
        const snap = buildSnapshot();
        return [
          { label:"활성 파이프라인", val:snap.totalPipe,       sub:`${snap.activeCount}개 딜`,          color:C.accent  },
          { label:"가중 예상 매출",  val:snap.weighted,        sub:"확률 반영",                         color:C.purple  },
          { label:"진행중 액션",     val:snap.pendingActCount, sub:`${snap.lateActCount}개 기한초과`,    color:snap.lateActCount>0?C.red:C.yellow },
          { label:"이번 주 마감",    val:snap.weekActCount,    sub:"액션",                              color:C.cyan    },
        ].map(m=><Card key={m.label}>
          <div style={{ fontSize:12, color:C.textMuted, fontWeight:600, letterSpacing:".07em", textTransform:"uppercase", marginBottom:8 }}>{m.label}</div>
          <div style={{ fontSize:24, fontWeight:900, color:m.color, marginBottom:2 }}>{m.val}</div>
          <div style={{ fontSize:12, color:C.textMuted }}>{m.sub}</div>
        </Card>);
      })()}
    </div>

    {/* ── 리포트 탭 ── */}
    <div style={{ display:"flex", gap:6, marginBottom:20, borderBottom:`2px solid ${C.border}` }}>
      {[{k:"pipeline",l:"📊 수주 추진 현황"},{k:"activity",l:"📝 주간 영업활동"},{k:"followup",l:"⏰ Follow-up"},{k:"dev",l:"🔬 신사업 개발"}].map(t=>(
        <button key={t.k} onClick={()=>setRtab(t.k)} style={{ padding:"10px 20px", fontSize:15, fontWeight:rtab===t.k?800:600, color:rtab===t.k?C.accent:C.textMuted, background:"transparent", border:"none", borderBottom:`3px solid ${rtab===t.k?C.accent:"transparent"}`, marginBottom:-2, cursor:"pointer", fontFamily:"inherit" }}>{t.l}</button>
      ))}
    </div>

    {/* ── 신사업 개발 (사업 검토 과제) ── */}
    {rtab==="dev" && (() => {
      const open = devOpps.filter(o=>o.stage!=="사업화결정" && o.stage!=="보류/중단");
      const closedThisWeek = devOpps.filter(o=>(o.stage==="사업화결정"||o.stage==="보류/중단") && (o.stageHistory||[]).some(h=>h.date>=week.start && h.date<=week.end && h.stage===o.stage));
      const rows = [...open, ...closedThisWeek].sort((a,b)=>(Number(b.value)||0)-(Number(a.value)||0));
      const evOf = (o) => [
        ...(o.activities||[]).map(a=>({ date:a.date, text:`${a.type||"활동"} — ${String(a.content||"").split("\n").map(x=>x.trim()).filter(Boolean)[0]||""}` })),
        ...(o.stageHistory||[]).map(h=>({ date:h.date, text:`단계 변경 → ${h.stage}` })),
      ].filter(e=>e.date).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,4);
      const cols = "minmax(200px,1.6fr) minmax(120px,1fr) 130px 110px minmax(260px,2.4fr) 90px";
      const th = { padding:"10px 12px", fontSize:14, fontWeight:800, color:C.text, textAlign:"center", background:C.surfaceUp, borderRight:`1px solid ${C.border}` };
      const td = { padding:"12px", fontSize:14, color:C.text, borderRight:`1px solid ${C.border}`, borderTop:`1px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"center", textAlign:"center" };
      return <Card style={{ padding:0, overflow:"hidden" }}>
        <div style={{ padding:"16px 20px", display:"flex", justifyContent:"space-between", alignItems:"baseline", flexWrap:"wrap", gap:8 }}>
          <div><span style={{ fontSize:18, fontWeight:800, color:C.text }}>신사업 개발 현황</span> <span style={{ fontSize:13, color:C.textMuted }}>· 진행 중 {open.length}건 · 금액 참고용(합계 제외)</span></div>
          <div style={{ fontSize:13, color:C.textMuted }}><span style={{ color:C.accent, fontWeight:700 }}>파란색</span> = 금주({week.label}) 업데이트</div>
        </div>
        <div style={{ display:"grid", gridTemplateColumns:cols }}>
          {["과제명","고객사/파트너","단계","참고 금액","최근 진행","담당"].map(h=><div key={h} style={th}>{h}</div>)}
          {rows.length===0 && <div style={{ gridColumn:"1 / -1", padding:"40px", textAlign:"center", color:C.textMuted, borderTop:`1px solid ${C.border}` }}>등록된 신사업 개발 과제가 없습니다</div>}
          {rows.map(o=>{
            const acc = clients.find(c=>c.id===o.accountId)||{};
            const evs = evOf(o);
            return <Fragment key={o.id}>
              <div style={td}><button onClick={()=>onNavigateToPipeline(o)} style={{ background:"none", border:"none", cursor:"pointer", fontFamily:"inherit", fontSize:14, fontWeight:700, color:C.text, textDecoration:"underline", textDecorationColor:C.accent, textDecorationThickness:"1.5px", textUnderlineOffset:4, textAlign:"center" }}>{o.name}</button></div>
              <div style={td}>{acc.name||"—"}</div>
              <div style={td}><StagePill stage={o.stage}/></div>
              <div style={td}>{o.value>0?fmt(o.value):"–"}</div>
              <div style={{ ...td, flexDirection:"column", alignItems:"flex-start", justifyContent:"center", textAlign:"left", gap:3 }}>
                {evs.length===0 ? <span style={{ color:C.textDim }}>기록 없음</span> : evs.map((e,i)=>{
                  const cur = e.date>=week.start && e.date<=week.end;
                  return <div key={i} style={{ fontSize:13, color:cur?C.accent:C.textMuted, fontWeight:cur?700:400 }}>{e.date.slice(5).replace("-","/")} · {e.text}</div>;
                })}
              </div>
              <div style={td}>{o.owner||"—"}</div>
            </Fragment>;
          })}
        </div>
      </Card>;
    })()}

    {/* ── 수주 추진 현황 표 ── */}
    {rtab==="pipeline" && (() => {
      const rows = filteredOpps
        .filter(o => o.stage !== "손실" && o.stage !== "수주확정")
        .slice().sort((a,b) => (Number(b.value)||0) - (Number(a.value)||0));
      const total = rows.reduce((sum,o)=>sum+(Number(o.value)||0),0);
      const firstLine = (t) => String(t||"").split("\n").map(x=>x.trim()).filter(Boolean)[0] || "";
      const cols = "minmax(120px,1fr) minmax(200px,1.6fr) 110px 110px minmax(260px,2.6fr) 90px";
      const th = { padding:"10px 12px", fontSize:14, fontWeight:800, color:C.text, textAlign:"center", background:C.surfaceUp, borderRight:`1px solid ${C.border}` };
      const td = { padding:"12px", fontSize:15, color:C.text, borderRight:`1px solid ${C.border}`, display:"flex", alignItems:"center", justifyContent:"center", textAlign:"center", wordBreak:"keep-all", overflowWrap:"break-word" };
      return (
        <Card style={{ marginBottom:24, padding:0, overflow:"hidden" }}>
          <div style={{ padding:"16px 20px", borderBottom:`1px solid ${C.border}`, display:"flex", justifyContent:"space-between", alignItems:"baseline" }}>
            <div style={{ fontSize:18, fontWeight:800, color:C.text }}>수주 추진 현황 <span style={{ fontSize:13, color:C.textMuted, fontWeight:500 }}>· 금액 큰 순 · {rows.length}건</span></div>
            <div style={{ fontSize:13, color:C.textMuted }}><span style={{ color:C.accent, fontWeight:700 }}>파란색</span> = 금주({week.label}) 업데이트</div>
          </div>
          <div style={{ overflowX:"auto" }}>
            <div style={{ minWidth:900 }}>
              <div style={{ display:"grid", gridTemplateColumns:cols, borderBottom:`1px solid ${C.border}` }}>
                {["업체명","프로젝트명","예상 금액","예상 수주일","진행 단계","담당"].map(h=><div key={h} style={th}>{h}</div>)}
              </div>
              {rows.length===0 && <div style={{ padding:"28px", textAlign:"center", color:C.textMuted, fontSize:14 }}>진행 중인 파이프라인이 없습니다</div>}
              {rows.map(o => {
                const cl = clients.find(c => c.id === o.accountId) || {};
                const st = STAGE_MAP[o.stage] || {};
                const ev = [
                  ...(o.activities||[]).map(a=>({ date:a.date, text:`${a.type}${firstLine(a.content)?" — "+firstLine(a.content):""}` })),
                  ...(o.stageHistory||[]).map(h=>({ date:h.date, text:`단계 변경 → ${h.stage}` })),
                  ...actions.filter(a=>a.oppId===o.id && a.done && a.dueDate).map(a=>({ date:a.dueDate, text:`액션 완료: ${a.title}` })),
                ].filter(e=>e.date).sort((a,b)=>a.date.localeCompare(b.date)).slice(-4);
                return (
                  <div key={o.id} style={{ display:"grid", gridTemplateColumns:cols, borderBottom:`1px solid ${C.border}` }}>
                    <div style={{ ...td, fontWeight:700 }}>{cl.name||"—"}</div>
                    <div style={{ ...td, justifyContent:"flex-start", textAlign:"left" }}>
                      <button onClick={()=>onNavigateToPipeline&&onNavigateToPipeline(o)} style={{ background:"none", border:"none", cursor:"pointer", padding:0, fontFamily:"inherit", textAlign:"left" }}>
                        <span style={{ fontSize:16, fontWeight:700, color:C.text, textDecoration:"underline", textDecorationColor:C.accent, textDecorationThickness:"1.5px", textUnderlineOffset:4 }}>{o.name}</span>
                      </button>
                    </div>
                    <div style={{ ...td, fontWeight:800 }}>{fmt(o.value)}</div>
                    <div style={{ ...td, fontSize:14, color:o.closeDate&&o.closeDate<today()?C.red:C.text }}>{o.closeDate||"—"}</div>
                    <div style={{ ...td, display:"block", textAlign:"left", fontSize:14, lineHeight:1.7 }}>
                      <span style={{ display:"inline-block", marginBottom:4, padding:"1px 10px", borderRadius:20, fontSize:13, fontWeight:700, color:st.color, background:`${st.color}18` }}>{o.stage}</span>
                      {ev.length===0 && <div style={{ color:C.textMuted }}>기록 없음</div>}
                      {ev.map((e,i)=>{
                        const cur = e.date>=week.start && e.date<=week.end;
                        return <div key={i} style={{ color:cur?C.accent:C.text, fontWeight:cur?700:400 }}>{e.date.slice(5).replace("-","/")} · {e.text}</div>;
                      })}
                    </div>
                    <div style={{ ...td, fontSize:14, borderRight:"none" }}>{o.owner||"—"}</div>
                  </div>
                );
              })}
              <div style={{ display:"grid", gridTemplateColumns:cols, background:C.surfaceUp }}>
                <div style={{ ...th, gridColumn:"1 / 3", fontSize:16 }}>합 계</div>
                <div style={{ ...th, fontSize:16 }}>{fmt(total)}</div>
                <div style={{ ...th, gridColumn:"4 / 7", borderRight:"none" }}/>
              </div>
            </div>
          </div>
        </Card>
      );
    })()}

    {rtab==="activity" && <>
    {/* ── 주간 활동 Summary ── */}
    {(() => {
      // 금주/전주 탭용 상태는 WeeklyReport 컴포넌트 state 활용
      const summaryWeeks = [
        { key:"this", label:"금주", range: getWeekRange(weekOffset) },
        { key:"last", label:"전주", range: getWeekRange(weekOffset - 1) },
      ];

      return summaryWeeks.map(({ key, label, range: sw }) => {
        const weeklyActive = filteredOpps.map(opp => {
          const cl = clients.find(c => c.id === opp.accountId) || {};
          const s  = STAGE_MAP[opp.stage] || {};

          const weekActivities = (opp.activities || [])
            .filter(a => a.date >= sw.start && a.date <= sw.end)
            .sort((a,b) => b.date.localeCompare(a.date));

          const weekStageChanges = (opp.stageHistory || [])
            .filter(h => h.date >= sw.start && h.date <= sw.end)
            .sort((a,b) => b.date.localeCompare(a.date));

          const weekDoneActions = actions
            .filter(a => a.oppId === opp.id && a.done && a.dueDate >= sw.start && a.dueDate <= sw.end);

          const weekPendingActions = actions
            .filter(a => a.oppId === opp.id && !a.done && a.dueDate >= sw.start && a.dueDate <= sw.end);

          const totalEvents = weekActivities.length + weekStageChanges.length + weekDoneActions.length;
          if (totalEvents === 0) return null;

          return { opp, cl, s, weekActivities, weekStageChanges, weekDoneActions, weekPendingActions, totalEvents };
        }).filter(Boolean).sort((a,b) => b.totalEvents - a.totalEvents);

        // 고객사 DB 금주 히스토리
        // 고객사 DB 히스토리 — 연결된 영업기회의 사업부 기준으로 필터링
        const weekClientHistory = (clients||[]).map(client => {
          const clientDb = (db||{})[String(client.id)] || {};
          const weekHist = (clientDb.history||[])
            .filter(h => h.date && h.date >= sw.start && h.date <= sw.end)
            .sort((a,b) => b.date.localeCompare(a.date));
          if (weekHist.length === 0) return null;

          // 이 고객사와 연결된 영업기회 중 선택된 사업부에 속하는 것이 있는지 확인
          if (buFilter !== "전체") {
            const hasMatchingOpp = filteredOpps.some(o => String(o.accountId) === String(client.id));
            if (!hasMatchingOpp) return null;
          }

          return { client, weekHist };
        }).filter(Boolean);

        const isEmpty = weeklyActive.length === 0 && weekClientHistory.length === 0;

        const isLast = key === "last";

        return (
          <Card key={key} style={{ marginBottom:24, opacity: isLast ? 0.92 : 1 }}>
            {/* Section header */}
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:20, paddingBottom:14, borderBottom:`1px solid ${C.border}` }}>
              <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                {/* 금주/전주 뱃지 */}
                <div style={{ display:"flex", gap:4, background:C.surfaceUp, borderRadius:8, padding:"3px 4px", border:`1px solid ${C.border}` }}>
                  {[{k:"this",l:"금주"},{k:"last",l:"전주"}].map(t=>(
                    <span key={t.k} style={{ padding:"3px 10px", borderRadius:6, fontSize:12, fontWeight:700, background:t.k===key?C.surface:"transparent", color:t.k===key?C.text:C.textMuted, boxShadow:t.k===key?"0 1px 3px rgba(0,0,0,.06)":"none" }}>
                      {t.l}
                    </span>
                  ))}
                </div>
                <span style={{ fontSize:12, background:isLast?C.surfaceUp:C.accentSoft, color:isLast?C.textMuted:C.accent, borderRadius:10, padding:"2px 9px", fontWeight:700, border:`1px solid ${isLast?C.border:"transparent"}` }}>
                  {sw.label}
                </span>
                {isLast && <span style={{ fontSize:12, color:C.textDim }}>지난 주 활동 내역</span>}
              </div>
              <span style={{ fontSize:12, color:C.textMuted }}>
                {weeklyActive.length > 0 ? `딜 ${weeklyActive.length}건` : ""}{weekClientHistory.length > 0 ? ` · 고객사 ${weekClientHistory.length}곳` : ""}
              </span>
            </div>

            {/* Empty */}
            {isEmpty && (
              <div style={{ textAlign:"center", padding:"28px 0", color:C.textMuted, fontSize:13 }}>
                {isLast ? "전주 기록된 활동이 없습니다" : "이번 주 기록된 활동이 없습니다"}
              </div>
            )}

            {/* 파이프라인 업데이트 */}
            {weeklyActive.length > 0 && (
              <div style={{ marginBottom: weekClientHistory.length > 0 ? 20 : 0 }}>
                <div style={{ fontSize:13, color:C.textMuted, fontWeight:700, letterSpacing:".07em", marginBottom:10 }}>📦 파이프라인 업데이트</div>
                <div style={{ display:"grid", gridTemplateColumns:"minmax(200px,1fr) 2.4fr 1.3fr", gap:20, padding:"8px 18px", fontSize:14, fontWeight:800, color:C.text, borderBottom:`2px solid ${C.border}`, marginBottom:12 }}>
                  <div>제목</div><div>주요 내용</div><div>추진 전략</div>
                </div>
                <div style={{ display:"grid", gap:12 }}>
                  {weeklyActive.map(({ opp, cl, s, weekActivities, weekStageChanges, weekDoneActions, weekPendingActions }) => (
                    <div key={opp.id} style={{ background:C.surfaceUp, border:`1px solid ${C.border}`, borderRadius:12, padding:"16px 18px", display:"grid", gridTemplateColumns:"minmax(200px,1fr) 2.4fr 1.3fr", gap:20 }}>
                      <div>
                      <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                        <div style={{ display:"flex", alignItems:"center", gap:10, flex:1, minWidth:0 }}>
                          <div style={{ width:34, height:34, borderRadius:9, background:C.accentSoft, display:"flex", alignItems:"center", justifyContent:"center", fontSize:14, fontWeight:800, color:C.accent, flexShrink:0 }}>
                            {cl.name?.[0] || "?"}
                          </div>
                          <div style={{ minWidth:0 }}>
                            <button onClick={()=>onNavigateToPipeline&&onNavigateToPipeline(opp)}
                              style={{ background:"none", border:"none", cursor:"pointer", padding:0, textAlign:"left", fontFamily:"inherit" }}>
                              <div style={{ fontSize:18, fontWeight:700, color:C.text, textDecoration:"underline", textDecorationColor:C.accent, textDecorationThickness:"1.5px", textUnderlineOffset:4 }}>{opp.name}</div>
                            </button>
                            <div style={{ fontSize:15, fontWeight:600, color:C.text, marginTop:2 }}>{cl.name} <span style={{ color:C.textMuted, fontWeight:500 }}>· {opp.owner} 담당</span></div>
                          </div>
                        </div>
                        <div style={{ display:"flex", gap:8, alignItems:"center", flexShrink:0 }}>
                          <span style={{ display:"inline-flex", alignItems:"center", gap:4, padding:"2px 9px", borderRadius:20, fontSize:12, fontWeight:700, color:s.color, background:`${s.color}15` }}>
                            <span style={{ width:5, height:5, borderRadius:"50%", background:s.color }}/>
                            {opp.stage}
                          </span>
                          <span style={{ fontSize:13, fontWeight:800, color:s.color }}>{fmt(opp.value)}</span>
                        </div>
                      </div>

                      </div>
                      <div>
                      <div style={{ display:"grid", gap:6 }}>
                        {weekStageChanges.map((h, hi) => {
                          const sc = STAGE_MAP[h.stage] || {};
                          return (
                            <div key={h.id ?? `${h.date}-${h.stage}-${hi}`} style={{ display:"flex", gap:10, alignItems:"flex-start" }}>
                              <div style={{ minWidth:38, height:22, padding:"0 6px", borderRadius:6, background:`${sc.color||C.accent}18`, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, marginTop:1 }}>
                                <span style={{ fontSize:11, fontWeight:800, color:sc.color||C.accent }}>단계</span>
                              </div>
                              <div style={{ flex:1 }}>
                                <div style={{ display:"flex", alignItems:"center", gap:6, flexWrap:"wrap" }}>
                                  <span style={{ fontSize:12, fontWeight:700, color:sc.color||C.accent }}>→ {h.stage}</span>
                                  <span style={{ fontSize:12, color:C.textDim }}>{h.date} · {h.by}</span>
                                </div>
                                {h.note && <div style={{ fontSize:12, color:C.textMuted, lineHeight:1.5, marginTop:2 }}>{h.note}</div>}
                              </div>
                            </div>
                          );
                        })}
                        {weekActivities.map(a => (
                          <div key={a.id} style={{ display:"flex", gap:10, alignItems:"flex-start" }}>
                            <div style={{ minWidth:38, height:22, padding:"0 6px", borderRadius:6, background:C.accentSoft, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, marginTop:1 }}>
                              <span style={{ fontSize:11, fontWeight:800, color:C.accent }}>활동</span>
                            </div>
                            <div style={{ flex:1 }}>
                              <div style={{ display:"flex", alignItems:"center", gap:6, flexWrap:"wrap", marginBottom:2 }}>
                                <span style={{ fontSize:12, background:C.surfaceUp, border:`1px solid ${C.border}`, color:C.textMuted, padding:"1px 7px", borderRadius:6, fontWeight:700 }}>{a.type}</span>
                                <span style={{ fontSize:12, color:C.textDim }}>{a.date} · {a.by}</span>
                              </div>
                              <ActivityBody a={a} size={15} showNext={false}/>
                            </div>
                          </div>
                        ))}
                        {weekDoneActions.map(a => (
                          <div key={a.id} style={{ display:"flex", gap:10, alignItems:"flex-start" }}>
                            <div style={{ width:22, height:22, borderRadius:6, background:`${C.green}15`, display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, marginTop:1 }}>
                              <span style={{ fontSize:12, color:C.green, fontWeight:800 }}>✓</span>
                            </div>
                            <div style={{ flex:1 }}>
                              <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                                <span style={{ fontSize:12, color:C.green, fontWeight:700 }}>{a.title}</span>
                                <span style={{ fontSize:13, color:C.textMuted }}>{a.owner}</span>
                                <span style={{ fontSize:12, background:`${C.green}15`, color:C.green, padding:"1px 7px", borderRadius:10, fontWeight:700 }}>완료</span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      {weekPendingActions.length > 0 && (
                        <div style={{ marginTop:10, paddingTop:10, borderTop:`1px solid ${C.border}` }}>
                          <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase", marginBottom:6 }}>
                            {isLast ? "전주 미완료 액션" : "이번 주 마감 예정"}
                          </div>
                          <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
                            {weekPendingActions.map(a => {
                              const late = a.dueDate < today();
                              return (
                                <span key={a.id} style={{ fontSize:12, background:late?C.redSoft:C.accentSoft, color:late?C.red:C.accent, border:`1px solid ${late?C.red:C.accent}30`, padding:"3px 10px", borderRadius:20, fontWeight:600 }}>
                                  {late?"⚠ ":""}{a.title} ({a.owner})
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      </div>
                      <div style={{ borderLeft:`3px solid ${C.accent}`, paddingLeft:12 }}>
                        {(() => {
                          const strat = weekActivities.filter(a=>a.nextStep && String(a.nextStep).trim());
                          if (strat.length > 0) return <div style={{ display:"grid", gap:10 }}>
                            {strat.map(a=>(
                              <div key={a.id}>
                                {strat.length>1 && <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, marginBottom:2 }}>{a.date.slice(5).replace("-","/")} {a.type}</div>}
                                <RichText text={a.nextStep} size={14} summaryFirst={false}/>
                              </div>
                            ))}
                          </div>;
                          if (opp.strategyNote) return <div>
                            <RichText text={opp.strategyNote} size={14} summaryFirst={false}/>
                            <div style={{ fontSize:12, color:C.textDim, marginTop:4 }}>(파이프라인 기본 전략)</div>
                          </div>;
                          return <span style={{ fontSize:13, color:C.textDim }}>이번 주 입력된 추진 전략 없음</span>;
                        })()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 고객사 DB 히스토리 */}
            {weekClientHistory.length > 0 && (
              <div>
                {weeklyActive.length > 0 && <div style={{ height:1, background:C.border, marginBottom:16 }}/>}
                <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".07em", textTransform:"uppercase", marginBottom:12 }}>🏢 고객사 DB 업데이트</div>
                <div style={{ display:"grid", gap:10 }}>
                  {weekClientHistory.map(({ client, weekHist }) => {
                    const TYPE_CFG = {
                      "방문미팅": { icon:"🤝", color:C.accent }, "전화통화": { icon:"📞", color:C.green },
                      "화상회의": { icon:"💻", color:"#A78BFA" }, "이메일":   { icon:"✉️",  color:C.yellow },
                      "식사미팅": { icon:"🍽",  color:"#F472B6" }, "계약체결": { icon:"📝", color:C.green },
                      "기타":     { icon:"📌", color:C.textMuted },
                    };
                    return (
                      <div key={client.id} style={{ background:C.surfaceUp, border:`1px solid ${C.border}`, borderRadius:12, padding:"14px 18px" }}>
                        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:10 }}>
                          <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                            <div style={{ width:30, height:30, borderRadius:8, background:`${C.green}15`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:13, fontWeight:800, color:C.green }}>{client.name[0]}</div>
                            <button onClick={()=>onNavigateToClient&&onNavigateToClient(client)}
                              style={{ background:"none", border:"none", cursor:"pointer", padding:0, textAlign:"left", fontFamily:"inherit" }}>
                              <div style={{ fontSize:18, fontWeight:700, color:C.text, textDecoration:"underline", textDecorationColor:C.accent, textDecorationThickness:"1.5px", textUnderlineOffset:4 }}>{client.name}</div>
                              <div style={{ fontSize:15, color:C.textMuted }}>{client.industry} · {client.owner} 담당</div>
                            </button>
                          </div>
                          <span style={{ fontSize:12, background:`${C.green}12`, color:C.green, padding:"2px 9px", borderRadius:10, fontWeight:700 }}>{weekHist.length}건</span>
                        </div>
                        <div style={{ display:"grid", gap:6 }}>
                          {weekHist.map((h, hi) => {
                            const tc = TYPE_CFG[h.type] || TYPE_CFG["기타"];
                            return (
                              <div key={h.id ?? `${h.date}-${h.type||h.stage}-${hi}`} style={{ display:"flex", gap:8, alignItems:"flex-start", paddingLeft:4 }}>
                                <span style={{ fontSize:13, flexShrink:0 }}>{tc.icon}</span>
                                <div style={{ flex:1 }}>
                                  <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                                    <span style={{ fontSize:12, fontWeight:700, color:tc.color }}>{h.type}</span>
                                    <span style={{ fontSize:12, color:C.textDim }}>{h.date}{h.by ? ` · ${h.by}` : ""}</span>
                                  </div>
                                  {h.content && <div style={{ marginTop:2 }}><RichText text={h.content} size={15}/></div>}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>
        );
      });
    })()}


    </>}

    {rtab==="followup" && <>
    {/* ── 2주 이상 활동 없는 파이프라인 (Follow-up) ── */}
    {(() => {
      const STALE_DAYS = 14;
      const dayDiff = (d) => Math.floor((new Date(today()) - new Date(d)) / 86400000);
      const stale = filteredOpps
        .filter(o => o.stage !== "손실" && o.stage !== "수주확정")
        .map(o => {
          const cl = clients.find(c => c.id === o.accountId) || {};
          const dates = [
            ...(o.activities||[]).map(a=>a.date),
            ...(o.stageHistory||[]).map(h=>h.date),
            ...actions.filter(a=>a.oppId===o.id && a.done).map(a=>a.dueDate),
          ].filter(Boolean).sort();
          const last = dates.length ? dates[dates.length-1] : null;
          const lastAct = (o.activities||[]).slice().sort((a,b)=>(b.date||"").localeCompare(a.date||""))[0];
          const pending = actions.filter(a=>a.oppId===o.id && !a.done).sort((a,b)=>(a.dueDate||"").localeCompare(b.dueDate||""))[0];
          return { o, cl, last, idle: last ? dayDiff(last) : 9999, lastAct, pending };
        })
        .filter(x => x.idle >= STALE_DAYS)
        .sort((a,b) => b.idle - a.idle);
      return (
        <Card style={{ marginBottom:24 }}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16, paddingBottom:14, borderBottom:`1px solid ${C.border}` }}>
            <div style={{ fontSize:16, fontWeight:800, color:C.text }}>⏰ Follow-up 필요 — {STALE_DAYS}일 이상 활동 없음</div>
            <span style={{ fontSize:13, color:stale.length>0?C.red:C.green, fontWeight:700 }}>{stale.length}건</span>
          </div>
          {stale.length===0 ? (
            <div style={{ textAlign:"center", padding:"20px 0", color:C.textMuted, fontSize:14 }}>모든 파이프라인이 최근 {STALE_DAYS}일 내 활동이 있습니다 👍</div>
          ) : (
            <div style={{ display:"grid", gap:10 }}>
              {stale.map(({ o, cl, last, idle, lastAct, pending }) => {
                const st = STAGE_MAP[o.stage] || {};
                return (
                  <div key={o.id} style={{ background:C.surfaceUp, border:`1px solid ${C.border}`, borderLeft:`4px solid ${idle>=30?C.red:C.yellow}`, borderRadius:12, padding:"14px 18px" }}>
                    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:12 }}>
                      <div style={{ minWidth:0 }}>
                        <button onClick={()=>onNavigateToPipeline&&onNavigateToPipeline(o)} style={{ background:"none", border:"none", cursor:"pointer", padding:0, textAlign:"left", fontFamily:"inherit" }}>
                          <div style={{ fontSize:18, fontWeight:700, color:C.text, textDecoration:"underline", textDecorationColor:C.accent, textDecorationThickness:"1.5px", textUnderlineOffset:4 }}>{o.name}</div>
                        </button>
                        <div style={{ fontSize:15, fontWeight:600, color:C.text, marginTop:2 }}>{cl.name} <span style={{ color:C.textMuted, fontWeight:500 }}>· {o.owner} 담당</span></div>
                      </div>
                      <div style={{ textAlign:"right", flexShrink:0 }}>
                        <div style={{ fontSize:16, fontWeight:800, color:idle>=30?C.red:C.yellow }}>{last ? `${idle}일째 무활동` : "활동 기록 없음"}</div>
                        <div style={{ fontSize:13, color:C.textMuted }}>{o.stage} · {fmt(o.value)}{last?` · 마지막 ${last}`:""}</div>
                      </div>
                    </div>
                    {lastAct && (
                      <div style={{ marginTop:10, paddingTop:10, borderTop:`1px solid ${C.border}` }}>
                        <div style={{ fontSize:12, color:C.textMuted, fontWeight:700, marginBottom:4 }}>마지막 활동 ({lastAct.type} · {lastAct.date})</div>
                        <ActivityBody a={lastAct} size={14}/>
                      </div>
                    )}
                    <div style={{ marginTop:8, fontSize:13, color:pending?(pending.dueDate<today()?C.red:C.textMuted):C.red, fontWeight:600 }}>
                      {pending ? `${pending.dueDate<today()?"⚠ 기한초과 ":"예정 "}액션: ${pending.title} (${pending.owner||"—"}, ${pending.dueDate})` : "⚠ 예정된 액션 없음"}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      );
    })()}

    </>}

  </div>;
}

// ─── QUARTERLY TRACKER ────────────────────────────────────────────────────────
const QTR_RANGES = {
  Q1:{ months:[1,2,3],  label:"Q1 (1~3월)",  color:C.accent },
  Q2:{ months:[4,5,6],  label:"Q2 (4~6월)",  color:"#A78BFA" },
  Q3:{ months:[7,8,9],  label:"Q3 (7~9월)",  color:C.yellow },
  Q4:{ months:[10,11,12],label:"Q4 (10~12월)",color:C.green },
};

function getQtr(dateStr) {
  if (!dateStr) return null;
  const m = new Date(dateStr).getMonth() + 1;
  if (m <= 3)  return "Q1";
  if (m <= 6)  return "Q2";
  if (m <= 9)  return "Q3";
  return "Q4";
}
function getYear(dateStr) {
  if (!dateStr) return null;
  return String(new Date(dateStr).getFullYear());
}

function QuarterlyTracker({ opps, clients, goals, onUpdateGoals, onEditRevDate }) {
  const curYear = String(new Date().getFullYear());
  const [year, setYear]       = useState(curYear);
  const [editGoals, setEG]    = useState(false);
  const [goalForm, setGF]     = useState({});
  const [selQ, setSelQ]       = useState(null); // drill-down quarter

  const yearGoals  = goals[year] || { Q1:0, Q2:0, Q3:0, Q4:0 };
  const years      = [...new Set(["2024","2025","2026",...Object.keys(goals)])].sort();

  // Compute per-quarter actuals and forecast
  const qData = Object.entries(QTR_RANGES).map(([q, cfg]) => {
    const rd = (o) => o.revenueDate || o.closeDate || "";
    const won      = opps.filter(o => o.stage === "수주확정" && getYear(rd(o)) === year && getQtr(rd(o)) === q);
    const forecast = opps.filter(o => o.stage !== "수주확정" && o.stage !== "손실" && getYear(rd(o)) === year && getQtr(rd(o)) === q);
    const actualVal   = won.reduce((s,o) => s + o.value, 0);
    const forecastVal = forecast.reduce((s,o) => s + Math.round(o.value * o.probability / 100), 0);
    const target      = yearGoals[q] || 0;
    const achRate     = target > 0 ? Math.min(Math.round(actualVal / target * 100), 100) : 0;
    const forecastRate= target > 0 ? Math.min(Math.round((actualVal + forecastVal) / target * 100), 100) : 0;
    return { q, ...cfg, target, actualVal, forecastVal, achRate, forecastRate, won, forecast };
  });

  const totalTarget   = Object.values(yearGoals).reduce((s,v) => s+v, 0);
  const totalActual   = qData.reduce((s,d) => s + d.actualVal, 0);
  const totalForecast = qData.reduce((s,d) => s + d.forecastVal, 0);

  // Revenue date edit modal
  const RevDateModal = ({ opp, onSave, onClose }) => {
    const [d, setD] = useState(opp.revenueDate || opp.closeDate || "");
    return <Modal title="매출 인식 예정일 수정" onClose={onClose}>
      <div style={{ marginBottom:16 }}>
        <div style={{ fontSize:14, fontWeight:600, color:C.text, marginBottom:4 }}>{opp.name}</div>
        <div style={{ fontSize:12, color:C.textMuted, marginBottom:16 }}>{fmt(opp.value)} · {opp.owner}</div>
        <Inp label="매출 인식 예정일" type="date" value={d} onChange={setD}/>
        <div style={{ fontSize:12, color:C.textMuted }}>※ 계약 체결 후 실제 매출이 인식되는 날짜 (closeDate와 다를 수 있습니다)</div>
      </div>
      <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}>
        <Btn variant="ghost" onClick={onClose}>{"취소"}</Btn>
        <Btn onClick={() => onSave(d)}>{"저장"}</Btn>
      </div>
    </Modal>;
  };

  // Drill-down quarter detail
  const DrillDown = ({ qd }) => {
    const allOpps = [...qd.won, ...qd.forecast].sort((a,b) => (a.revenueDate||a.closeDate||"").localeCompare(b.revenueDate||b.closeDate||""));
    return (
      <Card style={{ marginTop:20 }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16, paddingBottom:14, borderBottom:`1px solid ${C.border}` }}>
          <div>
            <span style={{ fontSize:15, fontWeight:700, color:C.text }}>{year} {qd.label} 파이프라인 상세</span>
            <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>
              확정 {fmt(qd.actualVal)} · 예상 {fmt(qd.forecastVal)} · 목표 {fmt(qd.target)}
            </div>
          </div>
          <Btn variant="ghost" size="sm" onClick={() => setSelQ(null)}>닫기</Btn>
        </div>

        {allOpps.length === 0 && <div style={{ textAlign:"center", padding:"32px 0", color:C.textMuted }}>이 분기에 배정된 파이프라인이 없습니다</div>}

        {/* Timeline header */}
        {allOpps.length > 0 && <div style={{ display:"grid", gridTemplateColumns:"2fr 1fr 1fr 1fr 1fr 80px", gap:12, padding:"8px 14px", background:C.surfaceUp, borderRadius:8, marginBottom:10, fontSize:12, fontWeight:700, color:C.textMuted, textTransform:"uppercase", letterSpacing:".06em" }}>
          <div>영업기회</div><div>매출 예정일</div><div>금액</div><div>단계</div><div>담당자</div><div>수정</div>
        </div>}

        <div style={{ display:"grid", gap:6 }}>
          {allOpps.map(o => {
            const cl  = clients.find(c => c.id === o.accountId) || {};
            const s   = STAGE_MAP[o.stage] || {};
            const rd  = o.revenueDate || o.closeDate || "";
            const won = o.stage === "수주확정";
            return (
              <div key={o.id} style={{ display:"grid", gridTemplateColumns:"2fr 1fr 1fr 1fr 1fr 80px", gap:12, alignItems:"center", padding:"12px 14px", background:won ? C.greenSoft : C.surface, border:`1px solid ${won ? C.green+"40" : C.border}`, borderRadius:10 }}>
                <div>
                  <div style={{ fontSize:13, fontWeight:700, color:C.text }}>{o.name}</div>
                  <div style={{ fontSize:12, color:C.textMuted }}>{cl.name}</div>
                </div>
                <div>
                  <div style={{ fontSize:13, fontWeight:600, color: rd ? C.text : C.textDim }}>{rd || "미설정"}</div>
                  <div style={{ fontSize:12, color:C.textMuted }}>{getQtr(rd) || "—"}</div>
                </div>
                <div>
                  <div style={{ fontSize:14, fontWeight:800, color: won ? C.green : s.color }}>{fmt(o.value)}</div>
                  {!won && <div style={{ fontSize:12, color:C.textMuted }}>가중 {fmt(Math.round(o.value * o.probability / 100))}</div>}
                </div>
                <span style={{ display:"inline-flex", alignItems:"center", gap:4, padding:"3px 9px", borderRadius:20, fontSize:12, fontWeight:700, color:s.color, background:`${s.color}15`, width:"fit-content" }}>
                  <span style={{ width:5, height:5, borderRadius:"50%", background:s.color }}/>{o.stage}
                </span>
                <div style={{ fontSize:12, color:C.textMuted }}>{o.owner}</div>
                <Btn size="sm" variant="ghost" onClick={() => onEditRevDate(o)}>{"수정"}</Btn>
              </div>
            );
          })}
        </div>
      </Card>
    );
  };

  return (
    <div>
      {/* Header */}
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:24 }}>
        <div>
          <h2 style={{ margin:0, fontSize:20, fontWeight:800, color:C.text }}>분기별 목표 & 실적</h2>
          <p style={{ margin:"4px 0 0", fontSize:13, color:C.textMuted }}>분기 목표 설정 · 파이프라인 매출 일정 관리 · 달성률 트래킹</p>
        </div>
        <div style={{ display:"flex", gap:10, alignItems:"center" }}>
          {/* Year selector */}
          <div style={{ display:"flex", background:C.surface, border:`1px solid ${C.border}`, borderRadius:8, overflow:"hidden" }}>
            {years.map(y => (
              <button key={y} onClick={() => setYear(y)} style={{ padding:"8px 18px", background:year===y?C.accent:"transparent", color:year===y?"#fff":C.textMuted, border:"none", cursor:"pointer", fontSize:13, fontWeight:600, fontFamily:"inherit" }}>{y}년</button>
            ))}
          </div>
          <Btn variant="ghost" onClick={() => { setGF({...yearGoals}); setEG(true); }}>목표 설정</Btn>
        </div>
      </div>

      {/* Year summary */}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:14, marginBottom:24 }}>
        {[
          { label:"연간 목표",      val:fmt(totalTarget),              sub:`${year}년 전체`,         color:C.accent  },
          { label:"확정 매출",      val:fmt(totalActual),              sub:`목표 대비 ${totalTarget>0?Math.round(totalActual/totalTarget*100):0}%`, color:C.green },
          { label:"예상 추가 매출", val:fmt(totalForecast),            sub:"가중치 반영 파이프라인",  color:C.purple  },
        ].map(m => (
          <Card key={m.label}>
            <div style={{ fontSize:12, color:C.textMuted, fontWeight:600, letterSpacing:".07em", textTransform:"uppercase", marginBottom:8 }}>{m.label}</div>
            <div style={{ fontSize:26, fontWeight:900, color:m.color, marginBottom:4 }}>{m.val}</div>
            <div style={{ fontSize:12, color:C.textMuted }}>{m.sub}</div>
          </Card>
        ))}
      </div>

      {/* Quarter cards */}
      <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:16, marginBottom:24 }}>
        {qData.map(qd => {
          const isSelected = selQ === qd.q;
          const overAch    = qd.achRate >= 100;
          return (
            <div key={qd.q} role="button" tabIndex={0} onClick={() => setSelQ(isSelected ? null : qd.q)} style={{ background:C.surface, border:`2px solid ${isSelected ? qd.color : C.border}`, borderRadius:14, padding:"20px", cursor:"pointer", transition:"border-color .2s, box-shadow .2s", boxShadow: isSelected ? `0 0 0 1px ${qd.color}30, 0 8px 24px rgba(0,0,0,.08)` : "0 1px 4px rgba(0,0,0,.06)" }}>
              {/* Q label */}
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:14 }}>
                <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                  <span style={{ width:10, height:10, borderRadius:"50%", background:qd.color, display:"block" }}/>
                  <span style={{ fontSize:16, fontWeight:900, color:qd.color }}>{qd.q}</span>
                  <span style={{ fontSize:12, color:C.textMuted }}>{qd.label.split(" ")[1]}</span>
                </div>
                {overAch && <span style={{ fontSize:12, background:C.greenSoft, color:C.green, padding:"2px 8px", borderRadius:10, fontWeight:700 }}>달성!</span>}
              </div>

              {/* Target */}
              <div style={{ fontSize:12, color:C.textMuted, marginBottom:4 }}>목표</div>
              <div style={{ fontSize:20, fontWeight:800, color:C.text, marginBottom:14 }}>{qd.target > 0 ? fmt(qd.target) : "미설정"}</div>

              {/* Progress bar — actual */}
              <div style={{ marginBottom:8 }}>
                <div style={{ display:"flex", justifyContent:"space-between", fontSize:12, color:C.textMuted, marginBottom:4 }}>
                  <span>확정 매출</span><span style={{ fontWeight:700, color:qd.color }}>{qd.achRate}%</span>
                </div>
                <div style={{ height:8, background:C.border, borderRadius:4, overflow:"hidden" }}>
                  <div style={{ width:`${qd.achRate}%`, height:"100%", background:qd.color, borderRadius:4, transition:"width .6s ease" }}/>
                </div>
                <div style={{ fontSize:12, fontWeight:700, color:qd.color, marginTop:4 }}>{fmt(qd.actualVal)}</div>
              </div>

              {/* Forecast bar */}
              {qd.forecastVal > 0 && (
                <div>
                  <div style={{ display:"flex", justifyContent:"space-between", fontSize:12, color:C.textMuted, marginBottom:4 }}>
                    <span>파이프라인 예상</span><span style={{ fontWeight:700, color:C.purple }}>{qd.forecastRate}%</span>
                  </div>
                  <div style={{ height:5, background:C.border, borderRadius:4, overflow:"hidden" }}>
                    <div style={{ width:`${qd.forecastRate}%`, height:"100%", background:C.purple, borderRadius:4, opacity:.7 }}/>
                  </div>
                  <div style={{ fontSize:12, color:C.purple, marginTop:3 }}>+{fmt(qd.forecastVal)} 예상</div>
                </div>
              )}

              {/* Deal count */}
              <div style={{ marginTop:12, paddingTop:10, borderTop:`1px solid ${C.border}`, display:"flex", gap:12 }}>
                <span style={{ fontSize:12, color:C.textMuted }}>완료 <strong style={{ color:C.green }}>{qd.won.length}</strong></span>
                <span style={{ fontSize:12, color:C.textMuted }}>진행 <strong style={{ color:qd.color }}>{qd.forecast.length}</strong></span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Drill-down */}
      {selQ && <DrillDown qd={qData.find(d => d.q === selQ)}/>}

      {/* All pipeline revenue schedule */}
      <Card style={{ marginTop: selQ ? 20 : 0 }}>
        <div style={{ fontSize:15, fontWeight:700, color:C.text, marginBottom:4 }}>전체 파이프라인 매출 일정</div>
        <div style={{ fontSize:12, color:C.textMuted, marginBottom:16 }}>매출 인식 예정일 기준 정렬 · 클릭하여 날짜 수정</div>

        {/* Group by quarter */}
        {Object.entries(QTR_RANGES).map(([q, cfg]) => {
          const rd = o => o.revenueDate || o.closeDate || "";
          const qOpps = opps
            .filter(o => o.stage !== "손실" && getYear(rd(o)) === year && getQtr(rd(o)) === q)
            .sort((a,b) => rd(a).localeCompare(rd(b)));
          if (qOpps.length === 0) return null;
          return (
            <div key={q} style={{ marginBottom:20 }}>
              <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:10 }}>
                <span style={{ width:8, height:8, borderRadius:"50%", background:cfg.color }}/>
                <span style={{ fontSize:13, fontWeight:700, color:cfg.color }}>{q}</span>
                <span style={{ fontSize:12, color:C.textMuted }}>{cfg.label}</span>
                <span style={{ fontSize:12, background:`${cfg.color}15`, color:cfg.color, padding:"1px 8px", borderRadius:10, fontWeight:700 }}>{qOpps.length}건</span>
                <span style={{ fontSize:12, color:cfg.color, fontWeight:700, marginLeft:"auto" }}>{fmt(qOpps.reduce((s,o) => s+(o.stage==="수주확정"?o.value:Math.round(o.value*o.probability/100)),0))}</span>
              </div>
              <div style={{ display:"grid", gap:6 }}>
                {qOpps.map(o => {
                  const cl  = clients.find(c => c.id === o.accountId) || {};
                  const s   = STAGE_MAP[o.stage] || {};
                  const won = o.stage === "수주확정";
                  const rdStr = rd(o);
                  return (
                    <div key={o.id} style={{ display:"flex", alignItems:"center", gap:14, padding:"10px 14px", background: won ? C.greenSoft : C.surfaceUp, border:`1px solid ${won ? C.green+"30" : C.border}`, borderRadius:8 }}>
                      <div style={{ width:4, height:32, borderRadius:2, background:s.color, flexShrink:0 }}/>
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ fontSize:13, fontWeight:600, color:C.text, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{o.name}</div>
                        <div style={{ fontSize:12, color:C.textMuted }}>{cl.name} · {o.owner}</div>
                      </div>
                      <div style={{ textAlign:"center", minWidth:80 }}>
                        <div style={{ fontSize:12, fontWeight:700, color:C.text }}>{rdStr || "미설정"}</div>
                        <div style={{ fontSize:12, color:C.textMuted }}>매출 예정일</div>
                      </div>
                      <span style={{ display:"inline-flex", alignItems:"center", gap:4, padding:"2px 9px", borderRadius:20, fontSize:12, fontWeight:700, color:s.color, background:`${s.color}15` }}>
                        <span style={{ width:5, height:5, borderRadius:"50%", background:s.color }}/>{o.stage}
                      </span>
                      <div style={{ textAlign:"right", minWidth:70 }}>
                        <div style={{ fontSize:13, fontWeight:800, color:won ? C.green : s.color }}>{fmt(won ? o.value : Math.round(o.value*o.probability/100))}</div>
                        {!won && <div style={{ fontSize:12, color:C.textMuted }}>가중치</div>}
                      </div>
                      <Btn size="sm" variant="ghost" onClick={e => { e.stopPropagation(); onEditRevDate(o); }}>날짜 수정</Btn>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Unscheduled */}
        {(() => {
          const unscheduled = opps.filter(o => {
            if (o.stage === "손실") return false;
            const rd = o.revenueDate || o.closeDate || "";
            return !rd || getYear(rd) !== year;
          });
          if (unscheduled.length === 0) return null;
          return (
            <div>
              <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:10 }}>
                <span style={{ width:8, height:8, borderRadius:"50%", background:C.textDim }}/>
                <span style={{ fontSize:13, fontWeight:700, color:C.textMuted }}>일정 미배정</span>
                <span style={{ fontSize:12, background:`${C.textDim}20`, color:C.textMuted, padding:"1px 8px", borderRadius:10, fontWeight:700 }}>{unscheduled.length}건</span>
              </div>
              <div style={{ display:"grid", gap:6 }}>
                {unscheduled.map(o => {
                  const cl = clients.find(c => c.id === o.accountId) || {};
                  const s  = STAGE_MAP[o.stage] || {};
                  return (
                    <div key={o.id} style={{ display:"flex", alignItems:"center", gap:14, padding:"10px 14px", background:C.surfaceUp, border:`1px solid ${C.border}`, borderRadius:8, opacity:.75 }}>
                      <div style={{ width:4, height:32, borderRadius:2, background:C.textDim, flexShrink:0 }}/>
                      <div style={{ flex:1 }}>
                        <div style={{ fontSize:13, fontWeight:600, color:C.text }}>{o.name}</div>
                        <div style={{ fontSize:12, color:C.textMuted }}>{cl.name} · {o.owner}</div>
                      </div>
                      <span style={{ fontSize:12, color:C.textDim }}>날짜 미설정</span>
                      <span style={{ display:"inline-flex", alignItems:"center", gap:4, padding:"2px 9px", borderRadius:20, fontSize:12, fontWeight:700, color:s.color, background:`${s.color}15` }}>
                        {o.stage}
                      </span>
                      <div style={{ fontSize:13, fontWeight:800, color:s.color }}>{fmt(o.value)}</div>
                      <Btn size="sm" variant="ghost" onClick={() => onEditRevDate(o)}>날짜 배정</Btn>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </Card>

      {/* Goal edit modal */}
      {editGoals && (
        <Modal title={`${year}년 분기별 목표 설정`} onClose={() => setEG(false)}>
          <div style={{ marginBottom:16, padding:"10px 14px", background:C.accentSoft, borderRadius:8, fontSize:13, color:C.accent }}>
            각 분기의 매출 목표를 설정하세요. 파이프라인 달성률 계산에 사용됩니다.
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
            {["Q1","Q2","Q3","Q4"].map(q => (
              <Inp key={q} label={`${q} 목표 (원) — ${QTR_RANGES[q].label}`}
                type="number"
                value={goalForm[q] || ""}
                onChange={v => setGF(p => ({...p, [q]: Number(v)}))}
                placeholder="예: 1000000000"
              />
            ))}
          </div>
          <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}>
            <Btn variant="ghost" onClick={() => setEG(false)}>{"취소"}</Btn>
            <Btn onClick={() => { onUpdateGoals(prev => ({...prev, [year]: goalForm})); setEG(false); }}>{"저장"}</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

// Helper: standalone RevDateModal outside QuarterlyTracker
function RevDateEditModal({ opp, onSave, onClose }) {
  const [d, setD] = useState(opp.revenueDate || opp.closeDate || "");
  return <Modal title="매출 인식 예정일 수정" onClose={onClose}>
    <div style={{ fontSize:14, fontWeight:600, color:C.text, marginBottom:4 }}>{opp.name}</div>
    <div style={{ fontSize:12, color:C.textMuted, marginBottom:16 }}>{fmt(opp.value)} · {opp.owner}</div>
    <Inp label="매출 인식 예정일" type="date" value={d} onChange={setD}/>
    <div style={{ fontSize:12, color:C.textMuted, marginBottom:20 }}>※ 계약 체결 후 실제 매출이 인식되는 날짜입니다</div>
    <div style={{ display:"flex", justifyContent:"flex-end", gap:10 }}>
      <Btn variant="ghost" onClick={onClose}>{"취소"}</Btn>
      <Btn onClick={() => onSave(d)}>{"저장"}</Btn>
    </div>
  </Modal>;
}
function GlobalSearch({ opps, clients, actions, onNavigate }) {
  const [query, setQuery]   = useState("");
  const [open, setOpen]     = useState(false);
  const [focused, setFocus] = useState(false);
  const inputRef = useState(null);

  const q = query.trim().toLowerCase();

  const results = q.length < 1 ? [] : (() => {
    const out = [];

    // Opportunities
    opps.forEach(o => {
      const cl = clients.find(c => c.id === o.accountId) || {};
      const match =
        o.name.toLowerCase().includes(q) ||
        (cl.name||"").toLowerCase().includes(q) ||
        o.owner.toLowerCase().includes(q) ||
        o.stage.toLowerCase().includes(q) ||
        (o.strategyNote||"").toLowerCase().includes(q) ||
        (o.nextStep||"").toLowerCase().includes(q) ||
        (o.competitors||"").toLowerCase().includes(q);
      if (match) out.push({ type:"opp", id:o.id, title:o.name, sub:`${cl.name||""} · ${o.stage} · ${o.owner}`, meta:fmt(o.value), color:STAGE_MAP[o.stage]?.color||C.accent, opp:o });
    });

    // Clients
    clients.forEach(c => {
      const match = c.name.toLowerCase().includes(q) || c.industry.toLowerCase().includes(q) || c.owner.toLowerCase().includes(q);
      if (match) out.push({ type:"client", id:c.id, title:c.name, sub:`${c.industry} · ${c.owner} 담당`, meta:"고객사", color:C.purple });
    });

    // Actions
    actions.forEach(a => {
      const o = opps.find(x => x.id === a.oppId) || {};
      const match = a.title.toLowerCase().includes(q) || a.owner.toLowerCase().includes(q);
      if (match) out.push({ type:"action", id:a.id, title:a.title, sub:`${o.name||""} · ${a.owner} · ${a.dueDate}`, meta:a.priority, color:a.done?C.green:isLate(a.dueDate)?C.red:C.yellow });
    });

    return out.slice(0, 8);
  })();

  const typeLabel = { opp:"영업기회", client:"고객사", action:"액션" };
  const typeIcon  = { opp:"◉", client:"▣", action:"◎" };

  const handleSelect = (item) => {
    if (item.type === "opp")    onNavigate("pipeline", item.opp);
    if (item.type === "client") onNavigate("clientdb", null);
    if (item.type === "action") onNavigate("actions",  null);
    setQuery(""); setOpen(false);
  };

  return (
    <div style={{ position:"relative", width:260 }}>
      {/* Search input */}
      <div style={{ display:"flex", alignItems:"center", gap:8, background:focused?C.surface:C.surfaceUp, border:`1px solid ${focused?C.accent:C.border}`, borderRadius:8, padding:"7px 12px", transition:"border-color .15s, background .15s" }}>
        <span style={{ fontSize:13, color:C.textMuted, flexShrink:0 }}>🔍</span>
        <input
          value={query}
          onChange={e=>{ setQuery(e.target.value); setOpen(true); }}
          onFocus={()=>{ setFocus(true); setOpen(true); }}
          onBlur={()=>{ setFocus(false); setTimeout(()=>setOpen(false), 150); }}
          placeholder="영업기회, 고객사, 액션 검색..."
          style={{ background:"none", border:"none", outline:"none", fontSize:13, color:C.text, width:"100%", fontFamily:"inherit" }}
        />
        {query && <button onClick={()=>{ setQuery(""); setOpen(false); }} style={{ background:"none", border:"none", cursor:"pointer", color:C.textMuted, fontSize:14, padding:0, lineHeight:1 }} aria-label="닫기">✕</button>}
      </div>

      {/* Dropdown */}
      {open && q.length > 0 && (
        <div style={{ position:"absolute", top:"calc(100% + 6px)", left:0, right:0, background:C.surface, border:`1px solid ${C.border}`, borderRadius:10, boxShadow:"0 8px 32px rgba(0,0,0,.12)", zIndex:999, overflow:"hidden", minWidth:340 }}>
          {results.length === 0 ? (
            <div style={{ padding:"20px 16px", textAlign:"center", fontSize:13, color:C.textMuted }}>
              "{query}" 검색 결과 없음
            </div>
          ) : (
            <div>
              {/* Group by type */}
              {["opp","client","action"].map(type => {
                const group = results.filter(r => r.type === type);
                if (!group.length) return null;
                return (
                  <div key={type}>
                    <div style={{ padding:"8px 14px 4px", fontSize:12, color:C.textDim, fontWeight:700, letterSpacing:".08em", textTransform:"uppercase", background:C.surfaceUp, borderBottom:`1px solid ${C.border}` }}>
                      {typeIcon[type]} {typeLabel[type]} ({group.length})
                    </div>
                    {group.map(item => (
                      <div
                        key={`${item.type}-${item.id}`}
                        onMouseDown={()=>handleSelect(item)}
                        style={{ display:"flex", alignItems:"center", gap:12, padding:"10px 14px", cursor:"pointer", borderBottom:`1px solid ${C.border}`, transition:"background .1s" }}
                        onMouseEnter={e=>e.currentTarget.style.background=C.surfaceUp}
                        onMouseLeave={e=>e.currentTarget.style.background="transparent"}
                      >
                        {/* Color dot */}
                        <div style={{ width:8, height:8, borderRadius:"50%", background:item.color, flexShrink:0 }}/>
                        <div style={{ flex:1, minWidth:0 }}>
                          {/* Highlight matching text */}
                          <div style={{ fontSize:13, fontWeight:600, color:C.text, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
                            {item.title}
                          </div>
                          <div style={{ fontSize:12, color:C.textMuted, marginTop:1, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
                            {item.sub}
                          </div>
                        </div>
                        <span style={{ fontSize:12, background:`${item.color}15`, color:item.color, padding:"2px 8px", borderRadius:10, fontWeight:700, flexShrink:0 }}>
                          {item.meta}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })}
              <div style={{ padding:"8px 14px", fontSize:12, color:C.textDim, textAlign:"right" }}>
                총 {results.length}건 · Enter로 이동
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── MOBILE APP ───────────────────────────────────────────────────────────────
const MC = {
  bg:"#F8F9FA", surface:"#FFFFFF", border:"#EBEBEB",
  accent:"#3B6FE8", accentSoft:"rgba(59,111,232,0.08)",
  green:"#10B981", greenSoft:"rgba(16,185,129,0.09)",
  yellow:"#F59E0B", yellowSoft:"rgba(245,158,11,0.10)",
  red:"#EF4444", redSoft:"rgba(239,68,68,0.09)",
  text:"#1A1A2E", textMuted:"#6B7494", textDim:"#C0C4D0",
};

// Quick activity log modal (mobile)
function MobileLogModal({ opps, onSave, onClose }) {
  const [oppId,   setOpp]  = useState(opps[0]?.id || "");
  const [type,    setType] = useState("방문미팅");
  const [content, setCont] = useState("");
  const [by,      setBy]   = useState("");

  const save = () => {
    if (!content.trim()) return;
    const entry = { id:uid(), date:today(), type, content, by };
    onSave(oppId, entry);
    onClose();
  };

  return (
    <div style={{ position:"fixed", inset:0, background:C.modalOverlay, zIndex:900, display:"flex", flexDirection:"column", justifyContent:"flex-end" }} onClick={onClose}>
      <div style={{ background:MC.surface, borderRadius:"20px 20px 0 0", padding:"24px 20px 36px", boxShadow:"0 -8px 32px rgba(0,0,0,.12)" }} onClick={e=>e.stopPropagation()}>
        {/* Handle bar */}
        <div style={{ width:40, height:4, background:MC.border, borderRadius:2, margin:"0 auto 20px" }}/>
        <div style={{ fontSize:16, fontWeight:700, color:MC.text, marginBottom:16 }}>활동 기록</div>

        {/* Opp select */}
        <div style={{ marginBottom:12 }}>
          <div style={{ fontSize:12, color:MC.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase", marginBottom:6 }}>영업기회</div>
          <select value={oppId} onChange={e=>setOpp(e.target.value)} style={{ width:"100%", background:MC.bg, border:`1px solid ${MC.border}`, borderRadius:10, padding:"12px 14px", color:MC.text, fontSize:15, outline:"none" }}>
            {opps.filter(o=>o.stage!=="손실").map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </div>

        {/* Type */}
        <div style={{ marginBottom:12 }}>
          <div style={{ fontSize:12, color:MC.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase", marginBottom:6 }}>유형</div>
          <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
            {["방문미팅","전화통화","화상회의","이메일","기타"].map(t=>(
              <button key={t} onClick={()=>setType(t)} style={{ padding:"8px 14px", borderRadius:20, border:`1px solid ${type===t?MC.accent:MC.border}`, background:type===t?MC.accentSoft:"transparent", color:type===t?MC.accent:MC.textMuted, fontSize:13, fontWeight:600, cursor:"pointer" }}>{t}</button>
            ))}
          </div>
        </div>

        {/* Content */}
        <div style={{ marginBottom:12 }}>
          <div style={{ fontSize:12, color:MC.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase", marginBottom:6 }}>내용</div>
          <textarea value={content} onChange={e=>setCont(e.target.value)} placeholder="미팅 내용을 간략히 기록하세요..." style={{ width:"100%", background:MC.bg, border:`1px solid ${MC.border}`, borderRadius:10, padding:"12px 14px", color:MC.text, fontSize:15, outline:"none", resize:"none", minHeight:90, fontFamily:"inherit", boxSizing:"border-box" }}/>
        </div>

        {/* By */}
        <div style={{ marginBottom:20 }}>
          <div style={{ fontSize:12, color:MC.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase", marginBottom:6 }}>작성자</div>
          <input value={by} onChange={e=>setBy(e.target.value)} placeholder="이름" style={{ width:"100%", background:MC.bg, border:`1px solid ${MC.border}`, borderRadius:10, padding:"12px 14px", color:MC.text, fontSize:15, outline:"none", boxSizing:"border-box" }}/>
        </div>

        <button onClick={save} style={{ width:"100%", background:MC.accent, color:"#fff", border:"none", borderRadius:12, padding:"16px", fontSize:15, fontWeight:700, cursor:"pointer" }}>
          기록 저장
        </button>
      </div>
    </div>
  );
}

function MobileApp({ opps, onUpdateOpps, actions, onUpdateActions, clients, db }) {
  const [mTab, setMTab]   = useState("actions"); // actions | pipeline | contacts
  const [logModal, setLM] = useState(false);
  const [search, setSearch] = useState("");
  const [dateF, setDateF]   = useState("오늘"); // 오늘 | 이번주 | 전체

  const todayStr = today();
  const weekEnd  = (() => { const d=new Date(); d.setDate(d.getDate()+(7-d.getDay())); return localDate(d); })();

  // Actions filtered
  const filteredActs = actions
    .filter(a => !a.done)
    .filter(a => {
      if (dateF==="오늘")   return a.dueDate === todayStr;
      if (dateF==="이번주") return a.dueDate >= todayStr && a.dueDate <= weekEnd;
      return true;
    })
    .sort((a,b)=>({높음:0,중간:1,낮음:2}[a.priority]||0)-({높음:0,중간:1,낮음:2}[b.priority]||0));

  // Toggle action done + auto-log
  const toggleAction = (id) => {
    const act = actions.find(a=>a.id===id);
    if (!act) return;
    onUpdateActions(prev=>prev.map(a=>a.id===id?{...a,done:true}:a));
    if (act.oppId) {
      const entry = { id:uid(), date:todayStr, type:"액션완료", content:`[액션 완료] ${act.title}`, by:act.owner||"—" };
      onUpdateOpps(prev=>prev.map(o=>o.id===act.oppId?{...o,activities:[entry,...(o.activities||[])]}:o));
    }
  };

  // Save activity log
  const saveLog = (oppId, entry) => {
    onUpdateOpps(prev=>prev.map(o=>o.id===oppId?{...o,activities:[entry,...(o.activities||[])]}:o));
  };

  // Contacts search
  const allContacts = clients.flatMap(cl => {
    const d = db[cl.id]||{contacts:[]};
    return d.contacts.map(c=>({...c, clientName:cl.name, clientIndustry:cl.industry}));
  }).filter(c => !search || c.name.includes(search) || c.clientName.includes(search) || (c.title||"").includes(search));

  // Pipeline top deals
  const activeOpps = opps
    .filter(o=>o.stage!=="손실"&&o.stage!=="수주확정")
    .sort((a,b)=>b.value*b.probability/100 - a.value*a.probability/100);
  const wonOpps = opps.filter(o=>o.stage==="수주확정");

  const lateCount  = actions.filter(a=>!a.done&&isLate(a.dueDate)).length;
  const todayCount = actions.filter(a=>!a.done&&a.dueDate===todayStr).length;

  const tabItems = [
    { id:"actionsTab",label:"액션",    icon:"✓" },
    { id:"pipeline",  label:"파이프라인", icon:"◉" },
    { id:"contacts",  label:"연락처",  icon:"👤" },
  ];

  return (
    <div style={{ minHeight:"100vh", background:MC.bg, fontFamily:"'DM Sans','Pretendard','Apple SD Gothic Neo',sans-serif", color:MC.text, paddingBottom:80 }}>

      {/* Mobile Header */}
      <div style={{ background:MC.surface, borderBottom:`1px solid ${MC.border}`, padding:"14px 20px", position:"sticky", top:0, zIndex:100, display:"flex", justifyContent:"space-between", alignItems:"center" }}>
        <div style={{ display:"flex", alignItems:"center", gap:8 }}>
          <div style={{ width:28, height:28, borderRadius:7, background:MC.accent, display:"flex", alignItems:"center", justifyContent:"center" }}>
            <span style={{ fontSize:12, fontWeight:900, color:"#fff" }}>S</span>
          </div>
          <div>
            <div style={{ fontSize:14, fontWeight:800, color:MC.text, letterSpacing:"-.02em" }}>SalesHub</div>
            <div style={{ fontSize:9, color:MC.textMuted, letterSpacing:".08em", textTransform:"uppercase" }}>Kangwon Energy</div>
          </div>
        </div>
        <div style={{ fontSize:12, color:MC.textMuted }}>{new Date().toLocaleDateString("ko-KR",{month:"short",day:"numeric",weekday:"short"})}</div>
      </div>

      {/* Content */}
      <div style={{ padding:"16px 16px 0" }}>

        {/* ── 액션 탭 ── */}
        {mTab==="actions" && <div>
          {/* Quick stats */}
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginBottom:16 }}>
            {[
              { label:"오늘 마감",  val:todayCount,  color:todayCount>0?MC.yellow:MC.textMuted, bg:todayCount>0?MC.yellowSoft:"transparent" },
              { label:"기한 초과",  val:lateCount,   color:lateCount>0?MC.red:MC.textMuted,    bg:lateCount>0?MC.redSoft:"transparent"    },
            ].map(s=>(
              <div key={s.label} style={{ background:MC.surface, border:`1px solid ${s.color}30`, borderRadius:12, padding:"14px 16px" }}>
                <div style={{ fontSize:12, color:MC.textMuted, fontWeight:600, marginBottom:4 }}>{s.label}</div>
                <div style={{ fontSize:28, fontWeight:900, color:s.color }}>{s.val}</div>
              </div>
            ))}
          </div>

          {/* Date filter pills */}
          <div style={{ display:"flex", gap:8, marginBottom:16 }}>
            {["오늘","이번주","전체"].map(f=>(
              <button key={f} onClick={()=>setDateF(f)} style={{ padding:"7px 16px", borderRadius:20, border:`1px solid ${dateF===f?MC.accent:MC.border}`, background:dateF===f?MC.accentSoft:"transparent", color:dateF===f?MC.accent:MC.textMuted, fontSize:13, fontWeight:600, cursor:"pointer" }}>{f}</button>
            ))}
          </div>

          {/* Action list */}
          {filteredActs.length === 0 && (
            <div style={{ textAlign:"center", padding:"48px 0", color:MC.textMuted }}>
              <div style={{ fontSize:36, marginBottom:8 }}>✓</div>
              <div style={{ fontSize:15, fontWeight:600, color:MC.text }}>모든 액션 완료!</div>
            </div>
          )}
          <div style={{ display:"grid", gap:10 }}>
            {filteredActs.map(a=>{
              const opp = opps.find(o=>o.id===a.oppId)||{};
              const ov  = isLate(a.dueDate);
              const priColor = PRI_CFG[a.priority]||MC.textMuted;
              return (
                <div key={a.id} style={{ background:MC.surface, border:`1px solid ${ov?MC.red+"40":MC.border}`, borderRadius:14, padding:"14px 16px", display:"flex", gap:14, alignItems:"flex-start" }}>
                  {/* Check button */}
                  <button onClick={()=>toggleAction(a.id)} style={{ width:26, height:26, borderRadius:8, border:`2px solid ${MC.border}`, background:"transparent", cursor:"pointer", flexShrink:0, marginTop:2, display:"flex", alignItems:"center", justifyContent:"center" }}/>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontSize:15, fontWeight:600, color:MC.text, marginBottom:4 }}>{a.title}</div>
                    <div style={{ fontSize:12, color:MC.textMuted, marginBottom:8 }}>{opp.name||"—"} · {a.owner}</div>
                    <div style={{ display:"flex", gap:8, alignItems:"center" }}>
                      <span style={{ fontSize:12, background:`${priColor}18`, color:priColor, padding:"2px 9px", borderRadius:10, fontWeight:700 }}>{a.priority}</span>
                      <span style={{ fontSize:12, color:ov?MC.red:MC.textMuted, fontWeight:ov?700:400 }}>{ov?"⚠ ":""}{a.dueDate}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>}

        {/* ── 파이프라인 탭 ── */}
        {mTab==="pipeline" && <div>
          {/* Summary pills */}
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:10, marginBottom:16 }}>
            {[
              { label:"활성 딜",  val:activeOpps.length,  color:MC.accent  },
              { label:"수주확정", val:wonOpps.length,     color:MC.green   },
              { label:"파이프라인", val:fmt(activeOpps.reduce((s,o)=>s+o.value,0)), color:MC.text },
            ].map(s=>(
              <div key={s.label} style={{ background:MC.surface, border:`1px solid ${MC.border}`, borderRadius:12, padding:"12px 14px" }}>
                <div style={{ fontSize:12, color:MC.textMuted, fontWeight:600, marginBottom:4 }}>{s.label}</div>
                <div style={{ fontSize:18, fontWeight:900, color:s.color }}>{s.val}</div>
              </div>
            ))}
          </div>

          {/* Deal list */}
          <div style={{ display:"grid", gap:10 }}>
            {activeOpps.map(o=>{
              const cl = clients.find(c=>c.id===o.accountId)||{};
              const s  = STAGE_MAP[o.stage]||{};
              const late = isLate(o.nextStepDate);
              return (
                <div key={o.id} style={{ background:MC.surface, border:`1px solid ${MC.border}`, borderRadius:14, padding:"16px" }}>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:10 }}>
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ fontSize:14, fontWeight:700, color:MC.text, marginBottom:2 }}>{o.name}</div>
                      <div style={{ fontSize:12, color:MC.textMuted }}>{cl.name} · {o.owner}</div>
                    </div>
                    <div style={{ textAlign:"right", flexShrink:0, marginLeft:12 }}>
                      <div style={{ fontSize:16, fontWeight:900, color:s.color }}>{fmt(o.value)}</div>
                      <div style={{ fontSize:12, color:MC.textMuted }}>{o.probability}%</div>
                    </div>
                  </div>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                    <span style={{ display:"inline-flex", alignItems:"center", gap:5, padding:"3px 10px", borderRadius:20, fontSize:12, fontWeight:700, color:s.color, background:`${s.color}15` }}>
                      <span style={{ width:5, height:5, borderRadius:"50%", background:s.color }}/>{o.stage}
                    </span>
                    {o.nextStep && (
                      <div style={{ fontSize:12, color:late?MC.red:MC.textMuted, maxWidth:160, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", textAlign:"right" }}>
                        {late?"⚠ ":""}{o.nextStep}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {activeOpps.length===0&&<div style={{ textAlign:"center", padding:"48px 0", color:MC.textMuted }}>활성 딜이 없습니다</div>}
          </div>
        </div>}

        {/* ── 연락처 탭 ── */}
        {mTab==="contacts" && <div>
          {/* Search */}
          <div style={{ display:"flex", alignItems:"center", gap:10, background:MC.surface, border:`1px solid ${MC.border}`, borderRadius:12, padding:"12px 16px", marginBottom:16 }}>
            <span style={{ fontSize:16, color:MC.textMuted }}>🔍</span>
            <input
              value={search} onChange={e=>setSearch(e.target.value)}
              placeholder="이름, 고객사, 직책 검색..."
              style={{ background:"none", border:"none", outline:"none", fontSize:15, color:MC.text, width:"100%", fontFamily:"inherit" }}
            />
            {search&&<button onClick={()=>setSearch("")} style={{ background:"none", border:"none", color:MC.textMuted, fontSize:16, cursor:"pointer", padding:0 }} aria-label="닫기">✕</button>}
          </div>

          {/* Contact list */}
          <div style={{ display:"grid", gap:10 }}>
            {allContacts.length===0&&<div style={{ textAlign:"center", padding:"48px 0", color:MC.textMuted }}>{search?"검색 결과 없음":"등록된 담당자가 없습니다"}</div>}
            {allContacts.map((c,i)=>{
              const iColor = INFLUENCE_COLOR[c.influence||"검토자"]||MC.textMuted;
              return (
                <div key={`${c.id}-${i}`} style={{ background:MC.surface, border:`1px solid ${MC.border}`, borderRadius:14, padding:"16px" }}>
                  <div style={{ display:"flex", gap:12, alignItems:"center", marginBottom:10 }}>
                    <div style={{ width:44, height:44, borderRadius:"50%", background:`${iColor}18`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18, fontWeight:800, color:iColor, flexShrink:0 }}>{c.name[0]}</div>
                    <div style={{ flex:1, minWidth:0 }}>
                      <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:2 }}>
                        <span style={{ fontSize:15, fontWeight:700, color:MC.text }}>{c.name}</span>
                        {c.primary&&<span style={{ fontSize:12, background:MC.accentSoft, color:MC.accent, padding:"1px 7px", borderRadius:8, fontWeight:700 }}>주담당</span>}
                      </div>
                      <div style={{ fontSize:12, color:MC.textMuted }}>{c.title} · {c.clientName}</div>
                    </div>
                  </div>
                  <div style={{ display:"flex", gap:10, paddingTop:10, borderTop:`1px solid ${MC.border}` }}>
                    {c.phone&&(
                      <a href={`tel:${c.phone}`} style={{ flex:1, display:"flex", alignItems:"center", justifyContent:"center", gap:6, padding:"10px", background:MC.accentSoft, borderRadius:10, textDecoration:"none", color:MC.accent, fontSize:13, fontWeight:600 }}>
                        📞 전화
                      </a>
                    )}
                    {c.email&&(
                      <a href={`mailto:${c.email}`} style={{ flex:1, display:"flex", alignItems:"center", justifyContent:"center", gap:6, padding:"10px", background:`${MC.green}12`, borderRadius:10, textDecoration:"none", color:MC.green, fontSize:13, fontWeight:600 }}>
                        ✉ 이메일
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>}
      </div>

      {/* FAB — 활동 기록 (액션/파이프라인 탭에서만) */}
      {(mTab==="actions"||mTab==="pipeline") && (
        <button onClick={()=>setLM(true)} style={{ position:"fixed", bottom:88, right:20, width:56, height:56, borderRadius:"50%", background:MC.accent, color:"#fff", border:"none", cursor:"pointer", fontSize:24, display:"flex", alignItems:"center", justifyContent:"center", boxShadow:"0 4px 16px rgba(59,111,232,.45)", zIndex:200 }}>
          +
        </button>
      )}

      {/* Bottom Tab Bar */}
      <div style={{ position:"fixed", bottom:0, left:0, right:0, background:MC.surface, borderTop:`1px solid ${MC.border}`, display:"flex", zIndex:100, paddingBottom:"env(safe-area-inset-bottom, 0px)" }}>
        {tabItems.map(t=>(
          <button key={t.id} onClick={()=>setMTab(t.id)} style={{ flex:1, padding:"10px 0 12px", background:"none", border:"none", cursor:"pointer", display:"flex", flexDirection:"column", alignItems:"center", gap:4, fontFamily:"inherit" }}>
            <span style={{ fontSize:20, lineHeight:1 }}>{t.icon}</span>
            <span style={{ fontSize:12, fontWeight:mTab===t.id?700:500, color:mTab===t.id?MC.accent:MC.textMuted, letterSpacing:".02em" }}>{t.label}</span>
            {t.id==="actions"&&actions.filter(a=>!a.done&&a.dueDate===todayStr).length>0&&(
              <span style={{ position:"absolute", top:8, width:7, height:7, borderRadius:"50%", background:MC.red }}/>
            )}
          </button>
        ))}
      </div>

      {/* Activity log modal */}
      {logModal && <MobileLogModal opps={opps.filter(o=>o.stage!=="손실")} onSave={saveLog} onClose={()=>setLM(false)}/>}
    </div>
  );
}
function useIsMobile() {
  const [mobile, setMobile] = useState(typeof window !== "undefined" && window.innerWidth < 768);
  useEffect(() => {
    const handler = () => setMobile(window.innerWidth < 768);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);
  return mobile;
}

// TABS는 함수로 — 렌더 시점에 t()를 호출해야 언어 전환이 즉시 반영됨
const TABS = [
  { id:"dashboard", label:"대시보드",   icon:"◈" },
  { id:"pipeline",  label:"파이프라인", icon:"◉" },
  { id:"tracker",   label:"목표 트래킹", icon:"▦" },
  { id:"clientdb",  label:"고객사 DB",  icon:"▣" },
  { id:"actions",   label:"액션",       icon:"◎" },
];

// ─── LOGIN PAGE ───────────────────────────────────────────────────────────────
function LoginPage() {
  const { instance } = useMsal();
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState("");

  const handleLogin = async () => {
    setLoading(true); setError("");
    try {
      await instance.loginPopup(LOGIN_SCOPES);
    } catch(e) {
      if (e.errorCode !== "user_cancelled") setError("로그인에 실패했습니다. 다시 시도해주세요.");
    }
    setLoading(false);
  };

  return (
    <div style={{ minHeight:"100vh", background:C.bg, display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"'DM Sans','Pretendard','Apple SD Gothic Neo',sans-serif" }}>
      <div style={{ background:C.surface, border:"1px solid #E2E8F0", borderRadius:20, padding:"48px 44px", width:"100%", maxWidth:400, boxShadow:C.shadow, textAlign:"center" }}>
        {/* Logo */}
        <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:10, marginBottom:32 }}>
          <div style={{ width:44, height:44, borderRadius:12, background:"#3B6FE8", display:"flex", alignItems:"center", justifyContent:"center" }}>
            <span style={{ fontSize:20, fontWeight:900, color:"#fff" }}>S</span>
          </div>
          <div style={{ textAlign:"left" }}>
            <div style={{ fontSize:20, fontWeight:900, color:C.text, letterSpacing:"-.03em" }}>SalesHub</div>
            <div style={{ fontSize:12, color:C.textMuted, letterSpacing:".10em", textTransform:"uppercase" }}>Kangwon Energy</div>
          </div>
        </div>

        <div style={{ fontSize:22, fontWeight:800, color:C.text, marginBottom:8 }}>로그인</div>
        <div style={{ fontSize:14, color:C.textMuted, marginBottom:32, lineHeight:1.6 }}>
          강원에너지 Microsoft 365 계정으로<br/>로그인하세요
        </div>

        {/* MS Login Button */}
        <button onClick={handleLogin} disabled={loading} style={{ width:"100%", display:"flex", alignItems:"center", justifyContent:"center", gap:12, padding:"14px 20px", background:loading?"#E2E8F0":"#fff", border:"1.5px solid #E2E8F0", borderRadius:12, cursor:loading?"not-allowed":"pointer", fontSize:15, fontWeight:600, color:C.text, transition:"all .15s" }}>
          {/* Microsoft Logo SVG */}
          <svg width="20" height="20" viewBox="0 0 21 21" fill="none">
            <rect x="1" y="1" width="9" height="9" fill="#F25022"/>
            <rect x="11" y="1" width="9" height="9" fill="#7FBA00"/>
            <rect x="1" y="11" width="9" height="9" fill="#00A4EF"/>
            <rect x="11" y="11" width="9" height="9" fill="#FFB900"/>
          </svg>
          {loading ? "로그인 중..." : "Microsoft 365로 로그인"}
        </button>

        {error && <div style={{ marginTop:16, padding:"10px 14px", background:"#FEF2F2", border:"1px solid #FECACA", borderRadius:8, fontSize:13, color:C.red }}>{error}</div>}

        <div style={{ marginTop:28, fontSize:12, color:C.textDim, lineHeight:1.6 }}>
          강원에너지 임직원만 접근 가능합니다.<br/>
          문의: IT팀
        </div>
      </div>
    </div>
  );
}

// ─── AUTH WRAPPER — Access Control ───────────────────────────────────────────
function AuthenticatedApp() {
  const isAuthenticated = useIsAuthenticated();
  const { accounts }    = useMsal();
  const [accessStatus, setStatus] = useState("checking"); // checking | approved | pending | denied
  const [pendingUsers,  setPending] = useState([]);
  const account = accounts[0];
  const email   = (account?.username || account?.idTokenClaims?.email || account?.idTokenClaims?.preferred_username || "").toLowerCase().trim();
  const name    = account?.name || email;

  // Check access on login
  useEffect(() => {
    if (!isAuthenticated || !email) return;
    (async () => {
      try {
        const res  = await fetch(`${SB_URL}/rest/v1/allowed_users?email=eq.${encodeURIComponent(email)}&select=email,approved,role,name`, { headers:sbHeaders });
        const rows = await res.json();
        if (rows.length > 0 && rows[0].approved) {
          // 이름이 이메일로 저장되어 있으면 실제 이름으로 업데이트
          if (name && rows[0].name === email) {
            await fetch(`${SB_URL}/rest/v1/allowed_users?email=eq.${encodeURIComponent(email)}`, {
              method:"PATCH", headers:sbHeaders,
              body: JSON.stringify({ name }),
            });
          }
          setStatus("approved");
        } else if (rows.length > 0 && !rows[0].approved) {
          setStatus("pending");
        } else {
          // First time — Microsoft 계정 실제 이름으로 등록
          await fetch(`${SB_URL}/rest/v1/allowed_users`, {
            method:"POST",
            headers:{ ...sbHeaders, "Prefer":"resolution=merge-duplicates" },
            body: JSON.stringify({ email, name: name || email, role:"member", approved:false }),
          });
          setStatus("pending");
        }
      } catch(e) { setStatus("approved"); }
    })();
  }, [isAuthenticated, email]);

  if (!isAuthenticated) return <LoginPage/>;
  if (accessStatus === "checking") return <AccessCheckingPage/>;
  if (accessStatus === "pending")  return <AccessPendingPage email={email} name={name}/>;
  if (accessStatus === "denied")   return <AccessDeniedPage/>;
  return <App/>;
}

function AccessCheckingPage() {
  return (
    <div style={{ minHeight:"100vh", background:C.bg, display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"'DM Sans','Pretendard',sans-serif" }}>
      <div style={{ textAlign:"center" }}>
        <div style={{ width:48, height:48, border:`3px solid #E2E8F0`, borderTop:`3px solid #3B6FE8`, borderRadius:"50%", animation:"spin 1s linear infinite", margin:"0 auto 20px" }}/>
        <div style={{ fontSize:16, fontWeight:600, color:C.text }}>접근 권한 확인 중...</div>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    </div>
  );
}

function AccessPendingPage({ email, name }) {
  const { instance } = useMsal();
  return (
    <div style={{ minHeight:"100vh", background:C.bg, display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"'DM Sans','Pretendard',sans-serif" }}>
      <div style={{ background:C.surface, border:"1px solid #E2E8F0", borderRadius:20, padding:"48px 44px", width:"100%", maxWidth:420, boxShadow:C.shadow, textAlign:"center" }}>
        <div style={{ width:64, height:64, borderRadius:"50%", background:"#FEF9C3", display:"flex", alignItems:"center", justifyContent:"center", fontSize:28, margin:"0 auto 20px" }}>⏳</div>
        <div style={{ fontSize:22, fontWeight:800, color:C.text, marginBottom:8 }}>승인 대기 중</div>
        <div style={{ fontSize:14, color:C.textMuted, marginBottom:24, lineHeight:1.7 }}>
          <strong style={{ color:C.text }}>{name}</strong>님의 계정이<br/>
          관리자 승인을 기다리고 있습니다.<br/><br/>
          <span style={{ fontSize:12, color:C.textDim }}>{email}</span>
        </div>
        <div style={{ background:C.surfaceUp, border:"1px solid #E2E8F0", borderRadius:12, padding:"14px 16px", marginBottom:24, fontSize:13, color:C.textMuted, lineHeight:1.6 }}>
          관리자(jyshin@psmgroup.co.kr)에게<br/>
          접근 승인을 요청해주세요.
        </div>
        <button onClick={()=>instance.logoutPopup()} style={{ width:"100%", padding:"12px", background:"transparent", border:"1px solid #E2E8F0", borderRadius:10, fontSize:14, color:C.textMuted, cursor:"pointer" }}>
          로그아웃
        </button>
      </div>
    </div>
  );
}

function AccessDeniedPage() {
  const { instance } = useMsal();
  return (
    <div style={{ minHeight:"100vh", background:C.bg, display:"flex", alignItems:"center", justifyContent:"center", fontFamily:"'DM Sans','Pretendard',sans-serif" }}>
      <div style={{ background:C.surface, border:"1px solid #E2E8F0", borderRadius:20, padding:"48px 44px", width:"100%", maxWidth:420, textAlign:"center" }}>
        <div style={{ fontSize:48, marginBottom:16 }}>🚫</div>
        <div style={{ fontSize:22, fontWeight:800, color:C.text, marginBottom:8 }}>접근 거부됨</div>
        <div style={{ fontSize:14, color:C.textMuted, marginBottom:24 }}>이 계정은 SalesHub 접근이 허용되지 않습니다.</div>
        <button onClick={()=>instance.logoutPopup()} style={{ width:"100%", padding:"12px", background:"#EF4444", border:"none", borderRadius:10, fontSize:14, color:"#fff", cursor:"pointer", fontWeight:600 }}>
          로그아웃
        </button>
      </div>
    </div>
  );
}

// ─── ADMIN PANEL ──────────────────────────────────────────────────────────────
// 이름 인라인 편집 컴포넌트
function NameEditor({ email, currentName, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [val, setVal]         = useState(currentName);
  const [saving, setSaving]   = useState(false);

  const save = async () => {
    if (!val.trim()) return;
    setSaving(true);
    await fetch(`${SB_URL}/rest/v1/allowed_users?email=eq.${encodeURIComponent(email)}`, {
      method:"PATCH", headers:sbHeaders,
      body: JSON.stringify({ name: val.trim() }),
    });
    onSaved(val.trim());
    setEditing(false);
    setSaving(false);
  };

  if (editing) return (
    <div style={{ display:"flex", gap:6, alignItems:"center", marginBottom:2 }}>
      <input value={val} onChange={e=>setVal(e.target.value)}
        onKeyDown={e=>{ if(e.key==="Enter") save(); if(e.key==="Escape") setEditing(false); }}
        autoFocus
        style={{ background:C.surfaceUp, border:`1px solid ${C.accent}`, borderRadius:6, padding:"3px 8px", color:C.text, fontSize:13, fontWeight:700, outline:"none", width:130 }}
      />
      <button onClick={save} disabled={saving} style={{ padding:"3px 10px", background:C.accent, color:"#fff", border:"none", borderRadius:6, fontSize:12, cursor:"pointer", fontWeight:700 }}>저장</button>
      <button onClick={()=>setEditing(false)} style={{ padding:"3px 8px", background:"transparent", color:C.textMuted, border:`1px solid ${C.border}`, borderRadius:6, fontSize:12, cursor:"pointer" }}>취소</button>
    </div>
  );

  return (
    <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:2 }}>
      <span style={{ fontSize:13, fontWeight:700, color:currentName?C.text:C.textDim }}>
        {currentName || "이름 미설정"}
      </span>
      <button onClick={()=>{ setVal(currentName); setEditing(true); }} style={{ background:"none", border:"none", cursor:"pointer", color:C.textDim, fontSize:12, padding:0 }}>✏</button>
    </div>
  );
}

function AdminPanel({ onClose }) {
  const [users, setUsers]   = useState([]);
  const [loading, setLoad]  = useState(true);
  const [filter, setFilter] = useState("pending"); // pending | approved | all

  const loadUsers = async () => {
    setLoad(true);
    const res  = await fetch(`${SB_URL}/rest/v1/allowed_users?select=*&order=added_at.desc`, { headers:sbHeaders });
    const rows = await res.json();
    setUsers(Array.isArray(rows) ? rows : []);
    setLoad(false);
  };

  useEffect(() => { loadUsers(); }, []);

  const approve = async (email) => {
    await fetch(`${SB_URL}/rest/v1/allowed_users?email=eq.${encodeURIComponent(email)}`, {
      method:"PATCH", headers:sbHeaders,
      body: JSON.stringify({ approved:true }),
    });
    setUsers(prev => prev.map(u => u.email===email ? {...u, approved:true} : u));
  };

  const deny = async (email) => {
    if (!window.confirm(`${email} 접근을 거부하시겠습니까?`)) return;
    await fetch(`${SB_URL}/rest/v1/allowed_users?email=eq.${encodeURIComponent(email)}`, {
      method:"DELETE", headers:sbHeaders,
    });
    setUsers(prev => prev.filter(u => u.email !== email));
  };

  const pendingCount  = users.filter(u => !u.approved).length;
  const approvedCount = users.filter(u => u.approved).length;

  const filtered = users.filter(u =>
    filter === "all"     ? true :
    filter === "pending" ? !u.approved :
    u.approved
  );

  return (
    <div style={{ position:"fixed", inset:0, background:C.modalOverlay, zIndex:600, display:"flex", alignItems:"center", justifyContent:"center", padding:24 }} onClick={onClose}>
      <div style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:16, width:"100%", maxWidth:640, maxHeight:"80vh", overflow:"auto", padding:"28px 32px", boxShadow:C.shadowModal }} onClick={e=>e.stopPropagation()}>

        {/* Header */}
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:24 }}>
          <div>
            <div style={{ fontSize:18, fontWeight:700, color:C.text }}>사용자 관리</div>
            <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>SalesHub 접근 권한 승인 · 관리자 전용</div>
          </div>
          <button onClick={onClose} style={{ background:"none", border:"none", color:C.textMuted, cursor:"pointer", fontSize:20 }} aria-label="닫기">✕</button>
        </div>

        {/* Stats */}
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:12, marginBottom:20 }}>
          {[
            { label:"전체",     val:users.length,   color:C.text,   id:"all"      },
            { label:"승인 대기", val:pendingCount,  color:C.yellow, id:"pending"  },
            { label:"승인 완료", val:approvedCount, color:C.green,  id:"approved" },
          ].map(s=>(
            <div key={s.id} role="button" tabIndex={0} onClick={()=>setFilter(s.id)} style={{ background:filter===s.id?C.accentSoft:C.surfaceUp, border:`1px solid ${filter===s.id?C.accent:C.border}`, borderRadius:10, padding:"12px 14px", cursor:"pointer", textAlign:"center" }}>
              <div style={{ fontSize:22, fontWeight:900, color:s.color }}>{s.val}</div>
              <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>{s.label}</div>
            </div>
          ))}
        </div>

        {/* User list */}
        {loading && <div style={{ textAlign:"center", padding:"32px 0", color:C.textMuted }}>로딩 중...</div>}
        {!loading && filtered.length === 0 && (
          <div style={{ textAlign:"center", padding:"40px 0", color:C.textMuted }}>
            {filter==="pending" ? "대기 중인 사용자가 없습니다" : "해당하는 사용자가 없습니다"}
          </div>
        )}
        <div style={{ display:"grid", gap:10 }}>
          {filtered.map(u => {
            const displayName = (u.name && u.name !== u.email) ? u.name : "";
            return (
            <div key={u.email} style={{ display:"flex", alignItems:"center", gap:14, padding:"14px 16px", background:C.surfaceUp, border:`1px solid ${C.border}`, borderRadius:12 }}>
              {/* Avatar */}
              <div style={{ width:40, height:40, borderRadius:"50%", background:u.approved?C.greenSoft:C.yellowSoft, display:"flex", alignItems:"center", justifyContent:"center", fontSize:15, fontWeight:800, color:u.approved?C.green:C.yellow, flexShrink:0 }}>
                {(displayName||u.email)[0].toUpperCase()}
              </div>
              {/* Info — 이름 인라인 편집 */}
              <div style={{ flex:1, minWidth:0 }}>
                <NameEditor email={u.email} currentName={displayName} onSaved={newName=>{
                  setUsers(prev=>prev.map(x=>x.email===u.email?{...x,name:newName}:x));
                }}/>
                <div style={{ fontSize:12, color:C.textMuted, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{u.email}</div>
                <div style={{ fontSize:12, color:C.textDim, marginTop:1 }}>가입: {u.added_at?.slice(0,10)}</div>
              </div>
              {/* Status badge */}
              <span style={{ fontSize:12, padding:"3px 10px", borderRadius:20, fontWeight:700, background:u.approved?C.greenSoft:C.yellowSoft, color:u.approved?C.green:C.yellow, flexShrink:0 }}>
                {u.approved ? "승인됨" : "대기 중"}
              </span>
              {/* Actions */}
              <div style={{ display:"flex", gap:6, flexShrink:0 }}>
                {!u.approved && (
                  <button onClick={()=>approve(u.email)} style={{ padding:"6px 14px", background:C.green, color:"#fff", border:"none", borderRadius:8, fontSize:12, fontWeight:700, cursor:"pointer" }}>
                    승인
                  </button>
                )}
                {u.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase() && (
                  <button onClick={()=>deny(u.email)} style={{ padding:"6px 14px", background:"transparent", color:C.red, border:`1px solid ${C.red}30`, borderRadius:8, fontSize:12, fontWeight:700, cursor:"pointer" }}>
                    {u.approved ? "차단" : "거부"}
                  </button>
                )}
              </div>
            </div>
          );})}
        </div>

        {/* Refresh */}
        <div style={{ textAlign:"right", marginTop:16 }}>
          <button onClick={loadUsers} style={{ background:"none", border:"none", color:C.textMuted, cursor:"pointer", fontSize:13 }}>↻ 새로고침</button>
        </div>
      </div>
    </div>
  );
}

// ─── USER MENU (nav bar) ──────────────────────────────────────────────────────
// ─── Notification Center ─────────────────────────────────────────────────────
function useNotifications({ opps, actions, clients }) {
  const t = today();

  // 날짜 차이 계산 (일)
  const daysDiff = (dateStr) => {
    if (!dateStr) return 999;
    const diff = Math.floor((new Date(t) - new Date(dateStr)) / 86400000);
    return diff;
  };

  const notifs = [];

  // ① 기한 초과 액션 🔴
  actions.filter(a => !a.done && a.dueDate && a.dueDate < t).forEach(a => {
    const over = daysDiff(a.dueDate);
    const opp  = opps.find(o => o.id === a.oppId);
    notifs.push({
      id:      `overdue-${a.id}`,
      type:    "overdue",
      level:   "red",
      icon:    "⏰",
      title:   `기한 초과 — ${a.title}`,
      desc:    `${over}일 초과 · ${a.owner}${opp ? ` · ${opp.name}` : ""}`,
      date:    a.dueDate,
      oppId:   a.oppId,
      clientId:null,
    });
  });

  // ② 장기 미접촉 딜 🟡 (7일 이상 활동 없음, 손실/수주확정 제외)
  opps.filter(o => o.stage !== "손실" && o.stage !== "수주확정").forEach(opp => {
    const acts    = opp.activities || [];
    const stages  = opp.stageHistory || [];
    const lastAct = [...acts, ...stages]
      .map(a => a.date).filter(Boolean)
      .sort().reverse()[0];
    const days = lastAct ? daysDiff(lastAct) : daysDiff(null);
    const threshold = 14; // 14일 이상
    if (days >= threshold) {
      const cl = clients.find(c => c.id === opp.accountId);
      notifs.push({
        id:      `inactive-${opp.id}`,
        type:    "inactive",
        level:   days >= 21 ? "red" : "yellow",
        icon:    "📭",
        title:   `${days}일째 활동 없음 — ${opp.name}`,
        desc:    `${cl?.name || ""} · ${opp.stage} · ${opp.owner} 담당`,
        date:    lastAct || opp.closeDate,
        oppId:   opp.id,
        clientId:null,
      });
    }
  });

  // ③ 다음 액션 미설정 딜 🔵 (활성 딜인데 미완료 액션이 없음)
  opps.filter(o => o.stage !== "손실" && o.stage !== "수주확정").forEach(opp => {
    const hasAction = actions.some(a => a.oppId === opp.id && !a.done);
    if (!hasAction) {
      const cl = clients.find(c => c.id === opp.accountId);
      notifs.push({
        id:      `noaction-${opp.id}`,
        type:    "noaction",
        level:   "blue",
        icon:    "📋",
        title:   `다음 액션 없음 — ${opp.name}`,
        desc:    `${cl?.name || ""} · ${opp.stage} · ${opp.owner} 담당`,
        date:    null,
        oppId:   opp.id,
        clientId:null,
      });
    }
  });

  // 우선순위 정렬: red → yellow → blue, 같은 레벨은 날짜 오래된 순
  const order = { red:0, yellow:1, blue:2 };
  notifs.sort((a,b) => order[a.level] - order[b.level] || (a.date||"9999") < (b.date||"9999") ? -1 : 1);

  return notifs;
}

function NotificationCenter({ opps, actions, clients, onNavigateToPipeline }) {
  const [open,    setOpen]   = useState(false);
  const [filter,  setFilter] = useState("all");
  const [readIds, setReadIds] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem("sh-notif-read")||"[]")); }
    catch { return new Set(); }
  });

  const notifs  = useNotifications({ opps, actions, clients });
  const unreadNotifs = notifs.filter(n => !readIds.has(n.id));
  const filtered = (filter === "all" ? notifs : notifs.filter(n=>n.level===filter));
  const unread   = unreadNotifs.length;
  const redCount = unreadNotifs.filter(n=>n.level==="red").length;

  const markRead = (id) => {
    setReadIds(prev => {
      const next = new Set([...prev, id]);
      localStorage.setItem("sh-notif-read", JSON.stringify([...next]));
      return next;
    });
  };

  const markAllRead = () => {
    const allIds = notifs.map(n=>n.id);
    setReadIds(prev => {
      const next = new Set([...prev, ...allIds]);
      localStorage.setItem("sh-notif-read", JSON.stringify([...next]));
      return next;
    });
  };

  const LEVEL = {
    red:    { bg:C.redSoft,    border:`${C.red}30`,    color:C.red    },
    yellow: { bg:C.yellowSoft, border:`${C.yellow}30`, color:C.yellow },
    blue:   { bg:C.accentSoft, border:`${C.accent}30`, color:C.accent },
  };

  const handleGo = (n) => {
    markRead(n.id);
    if (n.oppId) {
      const opp = opps.find(o=>o.id===n.oppId);
      if (opp) { onNavigateToPipeline(opp); setOpen(false); }
    }
  };

  return (
    <div style={{ position:"relative" }}>
      {/* 벨 버튼 */}
      <button onClick={()=>setOpen(o=>!o)} style={{ position:"relative", background:"none", border:`1px solid ${C.border}`, borderRadius:8, width:36, height:36, display:"flex", alignItems:"center", justifyContent:"center", cursor:"pointer", color:unread>0?C.red:C.textMuted, transition:"color .2s" }}>
        🔔
        {unread > 0 && (
          <span style={{ position:"absolute", top:-5, right:-5, minWidth:16, height:16, borderRadius:10, background:redCount>0?C.red:C.yellow, color:"#fff", fontSize:9, fontWeight:800, display:"flex", alignItems:"center", justifyContent:"center", padding:"0 3px", border:`2px solid ${C.surface}` }}>
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {/* 알림 패널 */}
      {open && <>
        <div onClick={()=>setOpen(false)} style={{ position:"fixed", inset:0, zIndex:199 }}/>
        <div style={{ position:"absolute", top:"calc(100% + 8px)", right:0, width:390, maxHeight:"70vh", background:C.surface, border:`1px solid ${C.border}`, borderRadius:14, boxShadow:C.shadowModal, zIndex:200, display:"flex", flexDirection:"column", overflow:"hidden" }}>

          {/* 패널 헤더 */}
          <div style={{ padding:"16px 18px 12px", borderBottom:`1px solid ${C.border}` }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12 }}>
              <div style={{ fontSize:14, fontWeight:700, color:C.text }}>
                🔔 알림 센터
                {unread > 0 && <span style={{ marginLeft:8, fontSize:12, background:redCount>0?C.redSoft:C.yellowSoft, color:redCount>0?C.red:C.yellow, padding:"2px 8px", borderRadius:10, fontWeight:700 }}>미확인 {unread}개</span>}
              </div>
              {/* 모두 읽음 버튼 */}
              {unread > 0 && (
                <button onClick={markAllRead} style={{ fontSize:12, color:C.accent, background:"none", border:"none", cursor:"pointer", fontWeight:600, fontFamily:"inherit", padding:"4px 8px", borderRadius:6, border:`1px solid ${C.accent}30` }}>
                  ✓ 모두 확인
                </button>
              )}
            </div>
            {/* 필터 탭 */}
            <div style={{ display:"flex", gap:6 }}>
              {[
                { id:"all",    label:`전체 ${notifs.length}` },
                { id:"red",    label:`⏰ 긴급 ${notifs.filter(n=>n.level==="red").length}` },
                { id:"yellow", label:`⚠ 주의 ${notifs.filter(n=>n.level==="yellow").length}` },
                { id:"blue",   label:`📋 확인 ${notifs.filter(n=>n.level==="blue").length}` },
              ].map(f=>(
                <button key={f.id} onClick={()=>setFilter(f.id)} style={{ padding:"4px 10px", borderRadius:20, border:`1px solid ${filter===f.id?C.accent:C.border}`, background:filter===f.id?C.accentSoft:"transparent", color:filter===f.id?C.accent:C.textMuted, fontSize:12, fontWeight:600, cursor:"pointer" }}>
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* 알림 목록 */}
          <div style={{ overflowY:"auto", flex:1 }}>
            {filtered.length === 0 && (
              <div style={{ textAlign:"center", padding:"40px 0", color:C.textMuted }}>
                <div style={{ fontSize:28, marginBottom:8 }}>✅</div>
                <div style={{ fontSize:13, fontWeight:600 }}>모든 알림 확인 완료!</div>
              </div>
            )}
            {filtered.map(n => {
              const lv   = LEVEL[n.level];
              const isRead = readIds.has(n.id);
              return (
                <div key={n.id}
                  style={{ display:"flex", gap:12, padding:"13px 18px", borderBottom:`1px solid ${C.border}`, cursor:n.oppId?"pointer":"default", background:isRead?C.surfaceUp:"transparent", transition:"background .15s", opacity:isRead?.65:1 }}
                  onClick={()=>handleGo(n)}
                  onMouseEnter={e=>{ if(n.oppId) e.currentTarget.style.background=C.surfaceUp; }}
                  onMouseLeave={e=>{ e.currentTarget.style.background=isRead?C.surfaceUp:"transparent"; }}>

                  {/* 미확인 도트 */}
                  <div style={{ position:"relative", flexShrink:0 }}>
                    <div style={{ width:32, height:32, borderRadius:8, background:lv.bg, border:`1px solid ${lv.border}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:14 }}>
                      {n.icon}
                    </div>
                    {!isRead && <span style={{ position:"absolute", top:-3, right:-3, width:8, height:8, borderRadius:"50%", background:lv.color, border:`2px solid ${C.surface}` }}/>}
                  </div>

                  {/* 내용 */}
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontSize:12, fontWeight:isRead?500:700, color:isRead?C.textMuted:C.text, marginBottom:2 }}>{n.title}</div>
                    <div style={{ fontSize:12, color:C.textMuted, lineHeight:1.4 }}>{n.desc}</div>
                    {n.date && <div style={{ fontSize:12, color:C.textDim, marginTop:3 }}>{n.date}</div>}
                  </div>

                  {/* 이동 or 확인 */}
                  <div style={{ display:"flex", flexDirection:"column", gap:4, alignSelf:"center", flexShrink:0 }}>
                    {n.oppId && <span style={{ color:isRead?C.textDim:C.accent, fontSize:12 }}>→</span>}
                    {!isRead && (
                      <button onClick={e=>{ e.stopPropagation(); markRead(n.id); }}
                        style={{ fontSize:9, color:C.textDim, background:"none", border:`1px solid ${C.border}`, borderRadius:4, padding:"2px 5px", cursor:"pointer", fontFamily:"inherit", lineHeight:1 }}>
                        읽음
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 푸터 */}
          <div style={{ padding:"10px 18px", borderTop:`1px solid ${C.border}`, background:C.surfaceUp, display:"flex", justifyContent:"space-between", alignItems:"center" }}>
            <div style={{ fontSize:12, color:C.textMuted }}>
              {unread > 0 ? `미확인 ${unread}개 · ` : "모두 확인됨 · "}클릭하면 딜로 이동
            </div>
            {notifs.length > 0 && unread === 0 && (
              <button onClick={()=>{ setReadIds(new Set()); localStorage.removeItem("sh-notif-read"); }} style={{ fontSize:12, color:C.textDim, background:"none", border:"none", cursor:"pointer", fontFamily:"inherit" }}>
                초기화
              </button>
            )}
          </div>
        </div>
      </>}
    </div>
  );
}

function UserMenu() {
  const { instance, accounts } = useMsal();
  const [open, setOpen]      = useState(false);
  const [adminPanel, setAP]  = useState(false);
  const account  = accounts[0];
  const name     = account?.name || account?.username || "사용자";
  const email    = account?.username || "";
  const initials = name.split(" ").map(n=>n[0]).join("").slice(0,2).toUpperCase() || "U";
  const isAdmin  = email.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  const handleLogout = () => {
    instance.logoutPopup({ postLogoutRedirectUri: window.location.origin });
  };

  return (
    <div style={{ position:"relative" }}>
      <button onClick={()=>setOpen(o=>!o)} style={{ display:"flex", alignItems:"center", gap:8, background:"none", border:"none", cursor:"pointer", padding:"4px 8px", borderRadius:8 }}>
        <div style={{ width:32, height:32, borderRadius:"50%", background:C.accent, display:"flex", alignItems:"center", justifyContent:"center", fontSize:12, fontWeight:800, color:"#fff" }}>{initials}</div>
        <div style={{ textAlign:"left" }}>
          <div style={{ fontSize:12, fontWeight:600, color:C.text, maxWidth:120, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{name}</div>
          <div style={{ fontSize:12, color:C.textMuted, maxWidth:120, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{email}</div>
        </div>
        <span style={{ fontSize:12, color:C.textMuted }}>▾</span>
      </button>

      {open && <>
        <div onClick={()=>setOpen(false)} style={{ position:"fixed", inset:0, zIndex:199 }}/>
        <div style={{ position:"absolute", top:"calc(100% + 8px)", right:0, background:C.surface, border:`1px solid ${C.border}`, borderRadius:12, padding:"6px", boxShadow:"0 8px 24px rgba(0,0,0,.12)", zIndex:200, minWidth:200 }}>
          <div style={{ padding:"10px 14px", borderBottom:`1px solid ${C.border}`, marginBottom:6 }}>
            <div style={{ fontSize:13, fontWeight:700, color:C.text }}>{name}</div>
            <div style={{ fontSize:12, color:C.textMuted, marginTop:2 }}>{email}</div>
            {isAdmin && <span style={{ fontSize:12, background:C.accentSoft, color:C.accent, padding:"1px 7px", borderRadius:8, fontWeight:700, marginTop:4, display:"inline-block" }}>관리자</span>}
          </div>
          {isAdmin && (
            <button onClick={()=>{ setOpen(false); setAP(true); }} style={{ width:"100%", display:"flex", alignItems:"center", gap:10, padding:"10px 14px", background:"none", border:"none", cursor:"pointer", borderRadius:8, fontSize:13, color:C.text, fontFamily:"inherit", textAlign:"left" }}>
              👥 사용자 관리
            </button>
          )}
          <button onClick={handleLogout} style={{ width:"100%", display:"flex", alignItems:"center", gap:10, padding:"10px 14px", background:"none", border:"none", cursor:"pointer", borderRadius:8, fontSize:13, color:C.red, fontFamily:"inherit", textAlign:"left" }}>
            → 로그아웃
          </button>
        </div>
      </>}

      {adminPanel && <AdminPanel onClose={()=>setAP(false)}/>}
    </div>
  );
}

export default function AppRoot() {
  return (
    <MsalProvider instance={msalInstance}>
      <AuthenticatedApp/>
    </MsalProvider>
  );
}

// ─── Admin config ────────────────────────────────────────────────────────────
const ADMIN_EMAIL = "jyshin@psmgroup.co.kr";

// ─── Quick Input (플로팅 빠른 입력) ─────────────────────────────────────────
function QuickInput({ opps, clients, actions, onSaveActivity, onSaveAction }) {
  const [fabHidden, setFabHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y > last + 6 && y > 120) setFabHidden(true);
      else if (y < last - 6 || y < 120) setFabHidden(false);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive:true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const [open,    setOpen]   = useState(false);
  const [mode,    setMode]   = useState(null);   // "activity" | "action"
  const [oppId,   setOppId]  = useState("");
  const [q,       setQ]      = useState("");     // 검색어
  const [form,    setForm]   = useState({});
  const [saved,   setSaved]  = useState(false);

  const activeOpps = opps.filter(o=>o.stage!=="손실"&&o.stage!=="수주확정");
  const filtered   = q ? activeOpps.filter(o=>o.name.includes(q)||(clients.find(c=>c.id===o.accountId)?.name||"").includes(q)) : activeOpps;
  const selOpp     = opps.find(o=>o.id===oppId);
  const selClient  = selOpp ? clients.find(c=>c.id===selOpp.accountId) : null;

  const reset = () => { setOpen(false); setMode(null); setOppId(""); setQ(""); setForm({}); setSaved(false); };

  const handleSave = () => {
    if (!oppId) return;
    if (mode==="activity") {
      const a = { id:uid(), date:today(), type:form.type||"방문미팅", content:form.content||"", clientRequest:form.clientRequest||"", by:form.by||"" };
      onSaveActivity(oppId, a);
    } else {
      const a = { id:uid(), oppId, title:form.title||"", owner:form.owner||"", dueDate:form.dueDate||"", priority:form.priority||"중간", done:false };
      onSaveAction(a);
    }
    setSaved(true);
    setTimeout(reset, 1200);
  };

  return <>
    {/* 플로팅 버튼 */}
    <button onClick={()=>setOpen(true)} aria-label="빠른 입력" tabIndex={fabHidden?-1:0} style={{ opacity:fabHidden?0:1, pointerEvents:fabHidden?"none":"auto", position:"fixed", bottom:28, right:28, width:52, height:52, borderRadius:"50%", background:C.accent, color:"#fff", border:"none", cursor:"pointer", fontSize:24, boxShadow:`0 4px 20px ${C.accentGlow}, 0 2px 8px rgba(0,0,0,.2)`, zIndex:400, display:"flex", alignItems:"center", justifyContent:"center", transition:"transform .15s, box-shadow .15s, opacity .2s" }}
      onMouseEnter={e=>{e.currentTarget.style.transform="scale(1.1)";}}
      onMouseLeave={e=>{e.currentTarget.style.transform="scale(1)";}}>
      ＋
    </button>

    {/* 모달 */}
    {open && <div style={{ position:"fixed", inset:0, background:C.modalOverlay, zIndex:500, display:"flex", alignItems:"flex-end", justifyContent:"center", padding:"0 0 80px" }} onClick={reset}>
      <div style={{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:20, padding:"24px 28px", width:"100%", maxWidth:520, boxShadow:C.shadowModal }} onClick={e=>e.stopPropagation()}>

        {saved ? (
          <div style={{ textAlign:"center", padding:"20px 0" }}>
            <div style={{ fontSize:36, marginBottom:8 }}>✅</div>
            <div style={{ fontSize:15, fontWeight:700, color:C.green }}>저장됐습니다!</div>
          </div>
        ) : !mode ? (
          // Step 1 — 모드 선택
          <div>
            <div style={{ fontSize:16, fontWeight:700, color:C.text, marginBottom:4 }}>빠른 입력</div>
            <div style={{ fontSize:13, color:C.textMuted, marginBottom:20 }}>무엇을 기록할까요?</div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
              <button onClick={()=>setMode("activity")} style={{ padding:"20px", borderRadius:12, border:`1.5px solid ${C.border}`, background:C.surfaceUp, cursor:"pointer", textAlign:"center", transition:"border-color .15s" }}
                onMouseEnter={e=>e.currentTarget.style.borderColor=C.accent}
                onMouseLeave={e=>e.currentTarget.style.borderColor=C.border}>
                <div style={{ fontSize:28, marginBottom:8 }}>🤝</div>
                <div style={{ fontSize:14, fontWeight:700, color:C.text }}>활동 기록</div>
                <div style={{ fontSize:12, color:C.textMuted, marginTop:4 }}>미팅, 통화, 이메일</div>
              </button>
              <button onClick={()=>setMode("action")} style={{ padding:"20px", borderRadius:12, border:`1.5px solid ${C.border}`, background:C.surfaceUp, cursor:"pointer", textAlign:"center", transition:"border-color .15s" }}
                onMouseEnter={e=>e.currentTarget.style.borderColor=C.accent}
                onMouseLeave={e=>e.currentTarget.style.borderColor=C.border}>
                <div style={{ fontSize:28, marginBottom:8 }}>📋</div>
                <div style={{ fontSize:14, fontWeight:700, color:C.text }}>액션 추가</div>
                <div style={{ fontSize:12, color:C.textMuted, marginTop:4 }}>할 일, 마감일 설정</div>
              </button>
            </div>
          </div>
        ) : !oppId ? (
          // Step 2 — 딜 선택
          <div>
            <button onClick={()=>setMode(null)} style={{ background:"none", border:"none", color:C.textMuted, cursor:"pointer", fontSize:13, marginBottom:12, padding:0, fontFamily:"inherit" }}>{"← 뒤로"}</button>
            <div style={{ fontSize:15, fontWeight:700, color:C.text, marginBottom:12 }}>
              {mode==="activity" ? "🤝 어느 딜에 활동을 기록할까요?" : "📋 어느 딜에 액션을 추가할까요?"}
            </div>
            {/* 검색 */}
            <input value={q} onChange={e=>setQ(e.target.value)} placeholder="딜 이름 또는 고객사 검색..." autoFocus style={{ width:"100%", background:C.surfaceUp, border:`1px solid ${C.border}`, borderRadius:8, padding:"10px 14px", color:C.text, fontSize:14, outline:"none", marginBottom:12, boxSizing:"border-box" }}/>
            <div style={{ maxHeight:240, overflowY:"auto", display:"grid", gap:6 }}>
              {filtered.slice(0,8).map(o=>{
                const cl = clients.find(c=>c.id===o.accountId)||{};
                const s  = STAGE_MAP[o.stage]||{};
                return <button key={o.id} onClick={()=>setOppId(o.id)} style={{ display:"flex", alignItems:"center", gap:12, padding:"10px 14px", background:C.surfaceUp, border:`1px solid ${C.border}`, borderRadius:8, cursor:"pointer", textAlign:"left", fontFamily:"inherit", transition:"border-color .15s" }}
                  onMouseEnter={e=>e.currentTarget.style.borderColor=C.accent}
                  onMouseLeave={e=>e.currentTarget.style.borderColor=C.border}>
                  <div style={{ width:32, height:32, borderRadius:8, background:C.accentSoft, display:"flex", alignItems:"center", justifyContent:"center", fontSize:13, fontWeight:800, color:C.accent, flexShrink:0 }}>{cl.name?.[0]||"?"}</div>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontSize:13, fontWeight:600, color:C.text, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{o.name}</div>
                    <div style={{ fontSize:12, color:C.textMuted }}>{cl.name} · <span style={{ color:s.color }}>{o.stage}</span></div>
                  </div>
                  <span style={{ fontSize:12, fontWeight:700, color:s.color, flexShrink:0 }}>{fmt(o.value)}</span>
                </button>;
              })}
              {filtered.length===0 && <div style={{ textAlign:"center", padding:"20px 0", color:C.textMuted, fontSize:13 }}>검색 결과 없음</div>}
            </div>
          </div>
        ) : (
          // Step 3 — 내용 입력
          <div>
            <button onClick={()=>setOppId("")} style={{ background:"none", border:"none", color:C.textMuted, cursor:"pointer", fontSize:13, marginBottom:12, padding:0, fontFamily:"inherit" }}>{"← 뒤로"}</button>
            {/* 선택된 딜 */}
            <div style={{ display:"flex", alignItems:"center", gap:10, padding:"10px 14px", background:C.accentSoft, borderRadius:10, marginBottom:16 }}>
              <div style={{ width:30, height:30, borderRadius:7, background:C.accent, display:"flex", alignItems:"center", justifyContent:"center", fontSize:12, fontWeight:800, color:"#fff" }}>{selClient?.name?.[0]||"?"}</div>
              <div>
                <div style={{ fontSize:13, fontWeight:700, color:C.text }}>{selOpp?.name}</div>
                <div style={{ fontSize:12, color:C.textMuted }}>{selClient?.name} · {selOpp?.stage}</div>
              </div>
            </div>

            {mode==="activity" ? <>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 12px" }}>
                <div style={{ marginBottom:12 }}>
                  <label style={{ display:"block", fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase", marginBottom:6 }}>유형</label>
                  <select value={form.type||"방문미팅"} onChange={e=>setForm(p=>({...p,type:e.target.value}))} style={{ width:"100%", background:C.surfaceUp, border:`1px solid ${C.border}`, borderRadius:8, padding:"9px 12px", color:C.text, fontSize:13, outline:"none" }}>
                    {["방문미팅","전화통화","화상회의","이메일","식사미팅","기타"].map(t=><option key={t}>{t}</option>)}
                  </select>
                </div>
                <Inp label="담당자" value={form.by||""} onChange={v=>setForm(p=>({...p,by:v}))} placeholder="이름"/>
              </div>
              <Inp label="활동 내용" value={form.content||""} onChange={v=>setForm(p=>({...p,content:v}))} multiline minHeight={80} placeholder="미팅 내용, 논의 사항 등"/>
              <Inp label="고객사 요청사항 (선택)" value={form.clientRequest||""} onChange={v=>setForm(p=>({...p,clientRequest:v}))} multiline minHeight={60} placeholder="고객사 요청, 피드백 등"/>
            </> : <>
              <Inp label="액션 내용" value={form.title||""} onChange={v=>setForm(p=>({...p,title:v}))} placeholder="예: 견적서 제출"/>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:"0 12px" }}>
                <OwnerSelect value={form.owner||""} onChange={v=>setForm(p=>({...p,owner:v}))}/>
                <Inp label="마감일" type="date" value={form.dueDate||""} onChange={v=>setForm(p=>({...p,dueDate:v}))}/>
                <div style={{ marginBottom:16 }}>
                  <label style={{ display:"block", fontSize:12, color:C.textMuted, fontWeight:700, letterSpacing:".06em", textTransform:"uppercase", marginBottom:6 }}>우선순위</label>
                  <select value={form.priority||"중간"} onChange={e=>setForm(p=>({...p,priority:e.target.value}))} style={{ width:"100%", background:C.surfaceUp, border:`1px solid ${C.border}`, borderRadius:8, padding:"9px 12px", color:C.text, fontSize:13, outline:"none" }}>
                    {["높음","중간","낮음"].map(p=><option key={p}>{p}</option>)}
                  </select>
                </div>
              </div>
            </>}

            <div style={{ display:"flex", gap:10, justifyContent:"flex-end", marginTop:4 }}>
              <button onClick={reset} style={{ padding:"10px 20px", borderRadius:8, border:`1px solid ${C.border}`, background:"transparent", color:C.textMuted, fontSize:14, cursor:"pointer", fontFamily:"inherit" }}>취소</button>
              <button onClick={handleSave} style={{ padding:"10px 24px", borderRadius:8, border:"none", background:C.accent, color:"#fff", fontSize:14, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>저장</button>
            </div>
          </div>
        )}
      </div>
    </div>}
  </>;
}

function App() {
  const isMobile = useIsMobile();
  const { accounts } = useMsal();
  useTheme(); // 테마 변경 시 리렌더링

  useEffect(() => {
    document.body.style.background = C.bg;
    document.body.style.transition = "background .3s, color .3s";
    document.body.style.color      = C.text;
  });

  const isAdmin = (accounts[0]?.username || "").toLowerCase() === ADMIN_EMAIL.toLowerCase();

  const [tab, sT]         = useState("dashboard");
  const [opps, sO]        = useState(INIT_OPPS);
  const [archived, sArch] = useState([]);
  const [clients, sCl]         = useState(INIT_CLIENTS);
  const [archivedClients, sACl] = useState([]); // archived clients
  const [db, sDb]               = useState(INIT_DB);
  const [archivedDb, sADb]      = useState({}); // archived clients_db
  const [meetings, sMt]   = useState(INIT_MEETINGS);
  const [actions, sAc]    = useState(INIT_ACTIONS);
  const [goals, sGoals]   = useState(INIT_GOALS);
  const [oppSel, setOppSel]       = useState(null);    // 파이프라인 상세 (opp id)
  const [clientSel, setClientSel] = useState(null);    // 고객사 상세 (client id)
  const [revEditOpp, setRE]     = useState(null);

  // ── History API — 화면 상태(탭 + 상세) 전체를 히스토리에 저장 ──
  const pushView = (st) => {
    try { window.history.replaceState({ ...(window.history.state||{}), scrollY: window.scrollY }, ""); } catch {}
    window.history.pushState(st, "", `#${st.tab}`);
    sT(st.tab); setOppSel(st.oppId||null); setClientSel(st.clientId||null);
    window.scrollTo(0, 0);
  };
  const navigate = (tabId) => pushView({ tab: tabId });

  useEffect(() => {
    const handlePop = (e) => {
      const st = e.state || { tab: "dashboard" };
      sT(st.tab || "dashboard"); setOppSel(st.oppId||null); setClientSel(st.clientId||null);
      setTimeout(() => window.scrollTo(0, st.scrollY || 0), 60);
    };
    window.addEventListener("popstate", handlePop);
    const hs = window.history.state;
    const hash = window.location.hash.replace("#", "");
    if (hs && hs.tab) { sT(hs.tab); setOppSel(hs.oppId||null); setClientSel(hs.clientId||null); }
    else {
      const validTab = TABS.find(t => t.id === hash);
      if (validTab) sT(validTab.id);
      window.history.replaceState({ tab: validTab ? validTab.id : "dashboard" }, "", `#${validTab ? validTab.id : "dashboard"}`);
    }
    return () => window.removeEventListener("popstate", handlePop);
  }, []);

  const handleNavigateToClient   = (client) => pushView({ tab:"clientdb", clientId: client.id });
  const handleNavigateToPipeline = (opp)    => pushView({ tab:"pipeline", oppId: opp.id });
  const salesOpps = opps.filter(o=>!isDev(o));   // 수주 영업 (합계·KPI 대상)
  const devOpps   = opps.filter(isDev);          // 신사업 개발 (합계 제외)
  // 목록 ↔ 상세 이동: 열기는 push, 닫기(뒤로)는 history.back
  const selectOpp = (o) => {
    if (o) pushView({ tab:"pipeline", oppId:o.id });
    else if (window.history.state?.oppId) window.history.back();
    else setOppSel(null);
  };
  const selectDevOpp = selectOpp;
  const [pipeMode, setPipeMode] = useState("sales");   // 파이프라인 탭 내 전환: sales | dev
  const _selOpp  = oppSel ? (opps.find(o=>o.id===oppSel) || archived.find(o=>o.id===oppSel)) : null;
  const devMode  = _selOpp ? isDev(_selOpp) : pipeMode === "dev";
  const selectClient = (c) => {
    if (c) pushView({ tab:"clientdb", clientId:c.id });
    else if (window.history.state?.clientId) window.history.back();
    else setClientSel(null);
  };
  const [dbReady, setDbReady] = useState(false);
  const [saving,  setSaving]  = useState(false);
  const [dbError, setDbError] = useState(""); // DB 에러 메시지
  const [saveFail, setSaveFail] = useState(0);  // 저장 실패 건수
  const syncSaveFail = () => setSaveFail(sbFailed.size);
  const retrySave = async () => { setSaving(true); await retrySbFailed(); setSaveFail(sbFailed.size); setSaving(false); };

  // 저장 실패를 놓치지 않도록: 개별 호출에서 처리되지 않은 DB 오류 수집, 미저장 상태에서 창 닫기 경고
  useEffect(() => {
    const onRej = (e) => {
      if (String(e.reason?.message || "").startsWith("[DB]")) { e.preventDefault(); setSaveFail(sbFailed.size); }
    };
    window.addEventListener("unhandledrejection", onRej);
    return () => window.removeEventListener("unhandledrejection", onRej);
  }, []);
  useEffect(() => {
    if (saveFail === 0) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveFail]);

  // 키보드 접근성: role="button"인 div를 Enter/Space로 실행
  useEffect(() => {
    const h = (e) => {
      const t = e.target;
      if ((e.key === "Enter" || e.key === " ") && t && t.getAttribute && t.getAttribute("role") === "button" && t.tagName !== "BUTTON") {
        e.preventDefault(); t.click();
      }
    };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, []);

  // ── Load from Supabase on mount ──
  useEffect(() => {
    (async () => {
      // 1. 연결 확인
      const connected = await sbPing();
      if (!connected) {
        setDbError("Supabase 연결 실패 — 프로젝트가 일시정지 상태일 수 있습니다. supabase.com에서 확인해주세요.");
        setDbReady(true);
        return;
      }

      // 2. 데이터 로드 (테이블별 개별 처리 — 하나 실패해도 나머지 로드)
      const load = async (table) => { try { return await sbGet(table); } catch(e) { console.error(e); return []; } };

      const [oppRows, dbRows, meetRows, actRows, goalRows, archRows, clRows, aclRows, adbRows] = await Promise.all([
        load("opps"), load("clients_db"), load("meetings"),
        load("actions"), load("goals"), load("archived_opps"),
        load("clients"), load("archived_clients"), load("archived_clients_db"),
      ]);

      if (oppRows.length)  sO(oppRows.map(r=>({
          ...r.data,
          stage: resolveStage(r.data.stage),
          stageHistory: (r.data.stageHistory||[]).map(h=>({...h, stage:resolveStage(h.stage)})),
        })));
      if (dbRows.length)   sDb(Object.fromEntries(dbRows.map(r=>[r.id, r.data])));
      if (meetRows.length) sMt(meetRows.map(r=>r.data));
      if (actRows.length)  sAc(actRows.map(r=>r.data));
      if (goalRows.length) sGoals(goalRows[0]?.data || INIT_GOALS);
      if (archRows.length) sArch(archRows.map(r=>r.data));
      if (clRows.length)   sCl(clRows.map(r=>r.data));
      if (aclRows.length)  sACl(aclRows.map(r=>r.data));
      if (adbRows.length)  sADb(Object.fromEntries(adbRows.map(r=>[r.id, r.data])));

      setDbReady(true);
    })();
  }, []);

  // ── Save helpers ──
  const saveOpps = async (updater) => {
    sO(prev => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      setSaving(true);
      // 변경된 딜만 저장 (전체 재저장 방지)
      const prevMap = Object.fromEntries(prev.map(o=>[o.id, JSON.stringify(o)]));
      const changed = next.filter(o => prevMap[o.id] !== JSON.stringify(o));
      const deleted  = prev.filter(o => !next.find(n=>n.id===o.id));
      Promise.all([
        ...changed.map(o => sbUpsert("opps", o.id, o)),
        ...deleted.map(o => sbDelete("opps", o.id)),
      ]).then(syncSaveFail, syncSaveFail).finally(() => setSaving(false));
      return next;
    });
  };
  const saveClients = async (updater) => {
    sCl(prev => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      setSaving(true);
      const prevMap = Object.fromEntries(prev.map(c=>[String(c.id), JSON.stringify(c)]));
      const changed = next.filter(c => prevMap[String(c.id)] !== JSON.stringify(c));
      const deleted  = prev.filter(c => !next.find(n=>n.id===c.id));
      Promise.all([
        ...changed.map(c => sbUpsert("clients", String(c.id), c)),
        ...deleted.map(c => sbDelete("clients", String(c.id))),
      ]).then(syncSaveFail, syncSaveFail).finally(() => setSaving(false));
      return next;
    });
  };
  const saveDb = async (updater) => {
    sDb(prev => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      setSaving(true);
      // 변경된 고객사 DB 항목만 저장
      const changed = Object.entries(next).filter(([id, data]) =>
        JSON.stringify(prev[id]) !== JSON.stringify(data)
      );
      Promise.all(changed.map(([id, data]) => sbUpsert("clients_db", id, data)))
        .then(syncSaveFail, syncSaveFail).finally(() => setSaving(false));
      return next;
    });
  };
  const saveMeetings = async (updater) => {
    sMt(prev => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      setSaving(true);
      const prevMap = Object.fromEntries(prev.map(m=>[m.id, JSON.stringify(m)]));
      const changed = next.filter(m => prevMap[m.id] !== JSON.stringify(m));
      Promise.all(changed.map(m => sbUpsert("meetings", m.id, m)))
        .then(syncSaveFail, syncSaveFail).finally(() => setSaving(false));
      return next;
    });
  };
  const saveActions = async (updater) => {
    sAc(prev => {
      let next = typeof updater === "function" ? updater(prev) : updater;
      // 추가일/완료일 기록 (담당자별 추가·완료 집계용)
      const pm = new Map(prev.map(a => [a.id, a]));
      next = next.map(a => {
        const o = pm.get(a.id);
        let r = a;
        if (!o) {
          if (!r.createdAt) r = { ...r, createdAt: today() };
          if (r.done && !r.completedAt) r = { ...r, completedAt: today() };
        } else if (!o.done && r.done && !r.completedAt) r = { ...r, completedAt: today() };
        else if (o.done && !r.done && r.completedAt) { const { completedAt, ...rest } = r; r = rest; }
        return r;
      });
      setSaving(true);
      const prevMap = Object.fromEntries(prev.map(a=>[a.id, JSON.stringify(a)]));
      const changed = next.filter(a => prevMap[a.id] !== JSON.stringify(a));
      const deleted  = prev.filter(a => !next.find(n=>n.id===a.id));
      Promise.all([
        ...changed.map(a => sbUpsert("actions", a.id, a)),
        ...deleted.map(a => sbDelete("actions", a.id)),
      ]).then(syncSaveFail, syncSaveFail).finally(() => setSaving(false));
      return next;
    });
  };
  const saveGoals = async (updater) => {
    sGoals(prev => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      setSaving(true);
      sbUpsert("goals", "goals_main", next).then(syncSaveFail, syncSaveFail).finally(() => setSaving(false));
      return next;
    });
  };
  const archiveOpp = (opp) => {
    const entry = { ...opp, archivedAt: today() };
    sO(prev => prev.filter(o => o.id !== opp.id));
    sArch(prev => [entry, ...prev]);
    sbDelete("opps", opp.id);
    sbUpsert("archived_opps", opp.id, entry);
  };
  const restoreOpp = (opp) => {
    if (opp._permDelete) {
      sArch(prev => prev.filter(o => o.id !== opp.id));
      sbDelete("archived_opps", opp.id);
    } else {
      const restored = { ...opp, archivedAt: undefined };
      sArch(prev => prev.filter(o => o.id !== opp.id));
      sO(prev => [...prev, restored]);
      sbDelete("archived_opps", opp.id);
      sbUpsert("opps", restored.id, restored);
    }
  };

  // ── Client archive / restore ──
  const archiveClient = (client) => {
    const entry    = { ...client, archivedAt: today() };
    const clientDb = db[client.id] || {};
    // Remove from active
    sCl(prev => prev.filter(c => c.id !== client.id));
    sDb(prev => { const n={...prev}; delete n[client.id]; return n; });
    // Add to archived
    sACl(prev => [entry, ...prev]);
    sADb(prev => ({ ...prev, [client.id]: clientDb }));
    // Supabase
    sbDelete("clients", String(client.id));
    sbDelete("clients_db", String(client.id));
    sbUpsert("archived_clients",    String(client.id), entry);
    sbUpsert("archived_clients_db", String(client.id), clientDb);
  };

  const restoreClient = (client, permDelete = false) => {
    if (permDelete) {
      sACl(prev => prev.filter(c => c.id !== client.id));
      sADb(prev => { const n={...prev}; delete n[client.id]; return n; });
      sbDelete("archived_clients",    String(client.id));
      sbDelete("archived_clients_db", String(client.id));
    } else {
      const restored  = { ...client, archivedAt: undefined };
      const clientDb  = archivedDb[client.id] || {};
      sACl(prev => prev.filter(c => c.id !== client.id));
      sADb(prev => { const n={...prev}; delete n[client.id]; return n; });
      sCl(prev => [...prev, restored]);
      sDb(prev => ({ ...prev, [client.id]: clientDb }));
      sbDelete("archived_clients",    String(client.id));
      sbDelete("archived_clients_db", String(client.id));
      sbUpsert("clients",    String(client.id), restored);
      sbUpsert("clients_db", String(client.id), clientDb);
    }
  };

  // ── 모바일 뷰 ──
  if (isMobile) {
    return <MobileApp opps={salesOpps} onUpdateOpps={saveOpps} actions={actions} onUpdateActions={saveActions} clients={clients} db={db}/>;
  }

  const pending   = actions.filter(a=>!a.done).length;
  const lateCount = actions.filter(a=>!a.done&&isLate(a.dueDate)).length;

  const handleSearchNav = (targetTab, opp) => { if (opp) handleNavigateToPipeline(opp); else navigate(targetTab); };

  return <div style={{ minHeight:"100vh", background:C.bg, fontFamily:"'DM Sans','Pretendard','Apple SD Gothic Neo',sans-serif", color:C.text, transition:"background .3s, color .3s" }}>
    <style>{GLOBAL_A11Y_CSS(C.accent)}</style>
    <div style={{ borderBottom:`1px solid ${C.border}`, padding:"0 32px", background:C.surface, position:"sticky", top:0, zIndex:100, boxShadow:"0 1px 3px rgba(0,0,0,.06)" }}>
      <div style={{ maxWidth:1400, margin:"0 auto", display:"flex", alignItems:"center" }}>
        <div role="button" tabIndex={0} onClick={()=>navigate("dashboard")} style={{ padding:"14px 0", marginRight:40, display:"flex", alignItems:"center", gap:10, cursor:"pointer" }}>
          <div style={{ width:32, height:32, borderRadius:8, background:C.accent, display:"flex", alignItems:"center", justifyContent:"center" }}>
            <span style={{ fontSize:14, fontWeight:900, color:"#fff" }}>S</span>
          </div>
          <div>
            <div style={{ fontSize:15, fontWeight:900, letterSpacing:"-.03em", color:C.text }}>SalesHub</div>
            <div style={{ fontSize:9, color:C.textMuted, letterSpacing:".10em", textTransform:"uppercase", marginTop:-1 }}>Kangwon Energy</div>
          </div>
        </div>
        {TABS.map(t=><button key={t.id} onClick={()=>navigate(t.id)} style={{ padding:"18px 16px", background:"none", border:"none", cursor:"pointer", borderBottom:`2px solid ${tab===t.id?C.accent:"transparent"}`, color:tab===t.id?C.accent:C.textMuted, fontWeight:tab===t.id?700:500, fontSize:13, display:"flex", alignItems:"center", gap:6, transition:"color .15s", fontFamily:"inherit", whiteSpace:"nowrap", flexShrink:0 }}>
          <span style={{ fontSize:12 }}>{t.icon}</span>{t.label}
          {t.id==="actions"&&pending>0&&<span style={{ background:lateCount>0?C.red:C.accent, color:"#fff", borderRadius:10, padding:"1px 7px", fontSize:12, fontWeight:800 }}>{pending}</span>}
        </button>)}
        <div style={{ marginLeft:"auto", display:"flex", alignItems:"center", gap:12, whiteSpace:"nowrap", flexShrink:0 }}>
          {/* 알림 센터 */}
          <NotificationCenter opps={opps} actions={actions} clients={clients} onNavigateToPipeline={handleNavigateToPipeline}/>
          {/* DB status indicator */}
          {!dbReady && <span style={{ fontSize:12, color:C.textMuted, display:"flex", alignItems:"center", gap:5 }}>
            <span style={{ width:6, height:6, borderRadius:"50%", background:C.yellow, display:"inline-block" }}/>데이터 로딩 중...
          </span>}
          {dbReady && dbError && (
            <span style={{ fontSize:12, color:C.red, display:"flex", alignItems:"center", gap:5, cursor:"pointer", maxWidth:200 }} title={dbError}>
              <span style={{ width:6, height:6, borderRadius:"50%", background:C.red, display:"inline-block", flexShrink:0 }}/>
              DB 연결 오류 — <a href="https://supabase.com" target="_blank" rel="noopener noreferrer" style={{ color:C.red, fontWeight:700 }}>확인하기</a>
            </span>
          )}
          {dbReady && saveFail > 0 && (
            <span role="alert" style={{ fontSize:13, color:C.red, display:"flex", alignItems:"center", gap:8, fontWeight:700 }}>
              ⚠ 저장 실패 {saveFail}건 — 새로고침하면 사라집니다
              <button onClick={retrySave} style={{ background:C.red, color:C.btnText, border:"none", borderRadius:6, padding:"3px 10px", fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>다시 시도</button>
            </span>
          )}
          {dbReady && !dbError && saveFail === 0 && saving && <span style={{ fontSize:12, color:C.textMuted, display:"flex", alignItems:"center", gap:5 }}>
            <span style={{ width:6, height:6, borderRadius:"50%", background:C.accent, display:"inline-block" }}/>저장 중...
          </span>}
          {dbReady && !dbError && saveFail === 0 && !saving && <span style={{ fontSize:12, color:C.green, display:"flex", alignItems:"center", gap:5 }}>
            <span style={{ width:6, height:6, borderRadius:"50%", background:C.green, display:"inline-block" }}/>저장됨
          </span>}
          <GlobalSearch opps={opps} clients={clients} actions={actions} onNavigate={handleSearchNav}/>
          <ThemeToggle/>
          <span className="sh-date" style={{ fontSize:12, color:C.textMuted }}>{new Date().toLocaleDateString("ko-KR",{weekday:"short",month:"long",day:"numeric"})}</span>
          <UserMenu/>
        </div>
      </div>
    </div>

    <div style={{ maxWidth:1400, margin:"0 auto", padding:"28px 32px 110px" }}>
      <div style={{ display:tab==="dashboard"?"block":"none" }}><Dashboard opps={salesOpps} devOpps={devOpps} actions={actions} meetings={meetings} clients={clients} db={db} onNavigateToPipeline={handleNavigateToPipeline} onNavigateToClient={handleNavigateToClient}/></div>
      {tab==="pipeline" && <div>
        {!oppSel && <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:16 }}>
          <div role="tablist" aria-label="파이프라인 구분" style={{ display:"flex", background:C.surfaceUp, borderRadius:10, border:`1px solid ${C.border}`, overflow:"hidden" }}>
            {[{v:"sales",l:"수주 영업",n:salesOpps.length},{v:"dev",l:"신사업 개발",n:devOpps.length}].map(m=>(
              <button key={m.v} role="tab" aria-selected={devMode===(m.v==="dev")} onClick={()=>setPipeMode(m.v)} style={{ padding:"9px 20px", background:(devMode===(m.v==="dev"))?C.accent:"transparent", color:(devMode===(m.v==="dev"))?C.btnText:C.textMuted, border:"none", cursor:"pointer", fontSize:14, fontWeight:700, fontFamily:"inherit", whiteSpace:"nowrap" }}>{m.l} <span style={{ opacity:.75, fontWeight:600 }}>{m.n}</span></button>
            ))}
          </div>
        </div>}
        {devMode ? <DevPipeline opps={devOpps} onUpdateOpps={saveOpps} clients={clients} actions={actions} onUpdateActions={saveActions} selectedId={oppSel} onSelectOpp={selectOpp} archived={archived.filter(isDev)} onArchive={archiveOpp} onRestore={restoreOpp} isAdmin={isAdmin} onNavigateToClient={handleNavigateToClient}/> : <Pipeline  opps={salesOpps} onUpdateOpps={saveOpps} clients={clients} actions={actions} onUpdateActions={saveActions} selectedId={oppSel} onSelectOpp={selectOpp} meetings={meetings} onUpdateMeetings={saveMeetings} archived={archived.filter(o=>!isDev(o))} onArchive={archiveOpp} onRestore={restoreOpp} isAdmin={isAdmin} onNavigateToClient={handleNavigateToClient}/>}
      </div>}
            {tab==="tracker"  &&<QuarterlyTracker opps={salesOpps} clients={clients} goals={goals} onUpdateGoals={saveGoals} onEditRevDate={o=>setRE(o)}/>}
      {tab==="clientdb" &&<ClientDB  clients={clients} onUpdateClients={saveClients} db={db} onUpdateDb={saveDb} opps={opps} archivedClients={archivedClients} archivedDb={archivedDb} onArchiveClient={archiveClient} onRestoreClient={restoreClient} isAdmin={isAdmin} onNavigateToPipeline={handleNavigateToPipeline} selectedId={clientSel} onSelectClient={selectClient}/>}
      {tab==="actions"  &&<Actions   actions={actions} clients={clients} opps={opps} onUpdate={saveActions} onUpdateOpps={saveOpps} onNavigateToPipeline={handleNavigateToPipeline}/>}
    </div>
    {revEditOpp && <RevDateEditModal opp={revEditOpp} onClose={()=>setRE(null)}
      onSave={d=>{ saveOpps(prev=>prev.map(o=>o.id===revEditOpp.id?{...o,revenueDate:d}:o)); setRE(null); }}
    />}
    {/* 플로팅 빠른 입력 */}
    <QuickInput
      opps={opps}
      clients={clients}
      actions={actions}
      onSaveActivity={(oppId, act) => {
        saveOpps(prev => prev.map(o => {
          if (o.id !== oppId) return o;
          const acts = o.activities || [];
          return { ...o, activities: [...acts, act].sort((a,b)=>b.date.localeCompare(a.date)) };
        }));
      }}
      onSaveAction={(act) => saveActions(prev=>[...prev, act])}
    />
  </div>;
}
