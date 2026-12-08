"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Sparkles,
  Download,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Zap,
  GraduationCap,
  Cpu,
  RefreshCw,
  Layers,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";
import { Header } from "@/components/Header";
import { CATEGORIES } from "@/lib/categories";
import { generateScriptTemplate } from "@/lib/script-generator";
import { estimateSpeechSeconds, renderBrowserVideo } from "@/lib/browser-video";

type PipelineStatus = "idle" | "generating" | "success" | "error";

interface PipelineResult {
  video: string;
  durationSec: number;
  format: string;
  provenance: string;
  qualityPassed: boolean;
  qualityReport: string;
}

/** /api/auth/me 가 돌려주는 안전한 사용자 필드 중 UI에서 쓰는 값 */
interface AuthUser {
  monthlyLimit: number;
  usedCredits: number;
  bonusCredits: number;
  membershipTier?: string;
}

interface CreditsState {
  remainingCredits: number;
  monthlyLimit: number;
}

const TIER_LABEL: Record<string, string> = {
  free: "Free",
  basic: "Basic",
  standard: "Standard",
  premium: "Premium",
};

function estimateDuration(script: string) {
  // 렌더러의 실제 발화 속도 추정과 맞춰 15~60초로 클램프한다
  return Math.max(15, Math.min(60, Math.ceil(estimateSpeechSeconds(script) + 0.6)));
}

export default function AutoPage() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [credits, setCredits] = useState<CreditsState | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<"education" | "engineering">("engineering");
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>("mechanical-automotive");
  const [title, setTitle] = useState("비행기 날개의 원리와 양력 발생");
  const [script, setScript] = useState("");
  const [status, setStatus] = useState<PipelineStatus>("idle");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<PipelineResult | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [planLoading, setPlanLoading] = useState(false);
  const [planSource, setPlanSource] = useState<"llm" | "template" | null>(null);
  const [planWarning, setPlanWarning] = useState("");
  const timerRef = useRef<ReturnType<typeof setInterval>>();
  const videoRef = useRef<HTMLVideoElement>(null);
  // 이미 만든 주제는 LLM 프롬프트에 넘겨 같은 주제가 반복되지 않게 한다
  const recentTopicsRef = useRef<string[]>([]);

  const activeCategoryGroup = CATEGORIES.find((c) => c.id === selectedCategory);
  const activeSubcategory = activeCategoryGroup?.items.find((i) => i.id === selectedSubcategory);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      let authenticated = false;
      try {
        const res = await fetch("/api/render/credit", { cache: "no-store" });
        const data = await res.json();
        if (data.authenticated) {
          authenticated = true;
          setUser({
            monthlyLimit: data.credits.monthlyLimit,
            usedCredits: data.credits.usedCredits,
            bonusCredits: data.credits.bonusCredits,
            membershipTier: data.credits.membershipTier,
          });
          setCredits({
            remainingCredits: data.credits.remainingCredits,
            monthlyLimit: data.credits.monthlyLimit,
          });
        } else {
          setUser(null);
          setCredits(null);
        }
      } catch {
        // 네트워크 오류면 게스트 상태로 두고 로그인 안내를 띄운다
      }
      if (cancelled) return;
      setAuthChecked(true);

      // 첫 화면부터 LLM이 새 주제와 대본을 만들어 둔다 (게스트는 기본 대본)
      if (authenticated) {
        await generatePlan({ category: "engineering", subcategory: "mechanical-automotive", fresh: true });
      } else {
        applyTemplate("engineering", "mechanical-automotive");
      }
    })();

    return () => {
      cancelled = true;
      if (timerRef.current) clearInterval(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 마운트 시 1회만 초기화하기 위한 의도된 의존성 생략
  }, []);

  useEffect(() => {
    return () => {
      if (result?.video) URL.revokeObjectURL(result.video);
    };
  }, [result?.video]);

  // 카테고리 전환 시 기본 세부항목 선택 후 새 주제·대본 생성
  function handleSelectCategory(catId: "education" | "engineering") {
    setSelectedCategory(catId);
    const grp = CATEGORIES.find((c) => c.id === catId);
    if (grp && grp.items.length > 0) {
      setSelectedSubcategory(grp.items[0].id);
      void generatePlan({ category: catId, subcategory: grp.items[0].id, fresh: true });
    }
  }

  function handleSelectSubcategory(subId: string) {
    setSelectedSubcategory(subId);
    void generatePlan({ category: selectedCategory, subcategory: subId, fresh: true });
  }

  /** LLM을 못 쓸 때(게스트·오프라인) 쓰는 기본 대본 */
  function applyTemplate(catId: string, subId: string, topic?: string) {
    const res = generateScriptTemplate({
      category: catId,
      subcategory: subId,
      customTopic: topic || undefined,
      targetDurationSec: 45,
    });
    setTitle(res.title);
    setScript(res.narrationScript);
    setPlanSource("template");
  }

  function rememberTopic(next: string) {
    const list = recentTopicsRef.current.filter((t) => t !== next);
    list.push(next);
    recentTopicsRef.current = list.slice(-8);
  }

  /**
   * 내장 LLM이 주제(비어 있으면 새 주제)와 나레이션 대본을 함께 만든다.
   * 호출이 실패하면 같은 분야의 기본 대본으로 대체해 화면이 비지 않게 한다.
   */
  async function generatePlan(
    opts: { category?: string; subcategory?: string; topic?: string; fresh?: boolean } = {}
  ) {
    const targetCategory = opts.category ?? selectedCategory;
    const targetSubcategory = opts.subcategory ?? selectedSubcategory;
    const topic = opts.fresh ? "" : opts.topic ?? title;

    setPlanLoading(true);
    setPlanWarning("");
    try {
      const res = await fetch("/api/script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: targetCategory,
          subcategory: targetSubcategory,
          topic: topic.trim(),
          durationSec: 52,
          avoid: recentTopicsRef.current,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || typeof data.script !== "string" || !data.script.trim()) {
        throw new Error(data.error || "대본 생성 실패");
      }

      setTitle(data.title || topic || "");
      setScript(data.script);
      setPlanSource(data.source === "template" ? "template" : "llm");
      if (data.warning) setPlanWarning(data.warning);
      if (data.source !== "template" && data.title) rememberTopic(data.title);
    } catch {
      applyTemplate(targetCategory, targetSubcategory, topic);
      setPlanWarning("AI 대본 생성에 연결하지 못해 기본 대본으로 대체했습니다.");
    } finally {
      setPlanLoading(false);
    }
  }

  async function handleGenerate() {
    if (!script.trim() || !title.trim()) return;

    if (!user) {
      setError("로그인 후 영상을 만들 수 있습니다. Free 플랜으로 시작하려면 로그인해 주세요.");
      setStatus("error");
      return;
    }
    if (credits && credits.remainingCredits <= 0) {
      setError("이번 달 생성 횟수를 모두 사용했습니다. 멤버십을 업그레이드해 주세요.");
      setStatus("error");
      return;
    }

    const jobId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `job_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    setStatus("generating");
    setError("");
    setResult(null);
    setElapsed(0);
    setProgress("생성 크레딧을 확인하는 중...");

    // 렌더 전에 서버에서 로그인·잔여 크레딧을 확인하고 1회를 차감한다
    try {
      const res = await fetch("/api/render/credit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reserve",
          jobId,
          title: title.trim(),
          category: selectedCategory,
          subcategory: selectedSubcategory,
          durationSec: estimateDuration(script.trim()),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus("error");
        setError(
          data.error ||
            (res.status === 401
              ? "로그인 후 영상을 만들 수 있습니다."
              : "잔여 생성 크레딧이 부족합니다. 멤버십을 확인해 주세요.")
        );
        if (!data.error) {
          // 크레딧 안내 링크가 뜨도록 문구를 맞춘다
          setError("잔여 생성 크레딧이 부족합니다. 멤버십을 확인해 주세요.");
        }
        return;
      }
      if (typeof data.remainingCredits === "number") {
        setCredits((prev) => ({
          remainingCredits: data.remainingCredits,
          monthlyLimit: prev?.monthlyLimit ?? data.remainingCredits,
        }));
      }
    } catch {
      setStatus("error");
      setError("크레딧 확인 중 네트워크 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.");
      return;
    }

    const startTime = Date.now();
    timerRef.current = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startTime) / 1000));
    }, 1000);

    const durationSec = estimateDuration(script.trim());
    setProgress("실사풍 장면을 준비하고 영상을 렌더링 중...");

    try {
      const { blob, durationSec: renderedSec, themeLabel } = await renderBrowserVideo({
        script: script.trim(),
        title: title.trim(),
        category: selectedCategory,
        durationSec,
        topicHints: [activeSubcategory?.name, activeSubcategory?.description]
          .filter(Boolean)
          .join(" "),
        onProgress: (progress) => {
          setProgress(`브라우저에서 영상 인코딩 중... ${Math.round(progress * 100)}%`);
        },
      });
      const video = URL.createObjectURL(blob);

      setResult({
        video,
        durationSec: renderedSec,
        format: (blob.type || "video/webm").split(";")[0],
        provenance: `${themeLabel} 테마 팔레트 · 3D 스튜디오 모델 · 연속 컷 · 방송용 자막`,
        qualityPassed: blob.size > 0,
        qualityReport: `${themeLabel} 주제 맞춤 렌더 완료 · ${(blob.size / (1024 * 1024)).toFixed(1)} MB`,
      });
      setStatus("success");
      setProgress("완료되었습니다!");

      // 성공 기록 (크레딧은 이미 차감됨)
      fetch("/api/render/credit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "settle",
          jobId,
          title: title.trim(),
          category: selectedCategory,
          subcategory: selectedSubcategory,
          durationSec: renderedSec,
        }),
      }).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "영상 파이프라인 처리 중 오류가 발생했습니다.");
      setStatus("error");

      // 렌더 실패 시 차감한 크레딧을 되돌린다
      fetch("/api/render/credit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "refund",
          jobId,
          title: title.trim(),
          category: selectedCategory,
          subcategory: selectedSubcategory,
          durationSec: estimateDuration(script.trim()),
        }),
      })
        .then((res) => res.json())
        .then((data) => {
          if (typeof data.remainingCredits === "number") {
            setCredits((prev) => ({
              remainingCredits: data.remainingCredits,
              monthlyLimit: prev?.monthlyLimit ?? data.remainingCredits,
            }));
          }
        })
        .catch(() => {});
    } finally {
      if (timerRef.current) clearInterval(timerRef.current);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-24">
      <Header />
      <main className="mx-auto max-w-5xl px-3 py-6 sm:px-4 sm:py-8">
        <div className="mb-8 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white transition"
          >
            <ArrowLeft className="h-4 w-4" />
            홈으로 돌아가기
          </Link>

          {user ? (
            <div className="flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/60 px-3 py-1 text-[11px] sm:px-3.5 sm:text-xs">
              <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 font-semibold text-cyan-300">
                {TIER_LABEL[user.membershipTier || "free"] ?? "Free"}
              </span>
              <span className="text-slate-400">잔여</span>
              <span className="font-bold text-cyan-400">
                {credits ? credits.remainingCredits : Math.max(0, user.monthlyLimit - user.usedCredits) + user.bonusCredits}회
              </span>
              <Link href="/membership" className="text-indigo-400 font-semibold hover:underline ml-1">
                충전
              </Link>
            </div>
          ) : (
            authChecked && (
              <Link
                href="/login"
                className="rounded-full border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 transition"
              >
                로그인 / 무료로 시작
              </Link>
            )
          )}
        </div>

        {/* 상단 타이틀 */}
        <div className="mb-8">
          <div className="mb-2.5 inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-4 py-1 text-xs font-semibold text-cyan-300">
            <Zap className="h-3.5 w-3.5 text-cyan-400" />
            3D 스튜디오 숏츠 엔진
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
            3D 영상 숏츠 제작기
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            주제에 맞는 3D 모델을 스튜디오 조명으로 렌더링하고, 5막 카메라 무빙·나레이션·방송용 자막을 얹어 9:16 숏츠를 원클릭으로 제작합니다.
          </p>
        </div>

        {/* 로그인 게이트 — 로그인과 크레딧 없이는 영상을 만들 수 없다 */}
        {authChecked && !user && (
          <div className="mb-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 sm:p-6">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
              <AlertCircle className="h-4 w-4" />
              로그인 후 영상을 만들 수 있습니다
            </div>
            <p className="mt-2 text-xs sm:text-sm text-amber-100/80 leading-relaxed">
              Free 플랜은 가입 시 월 5회까지 무료 제공되고, 이후에는 Basic·Standard·Premium
              멤버십 또는 크레딧 충전으로 이어서 제작할 수 있습니다.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href="/login"
                className="rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-500 px-4 py-2.5 text-xs font-bold text-white hover:brightness-110 transition"
              >
                로그인
              </Link>
              <Link
                href="/signup"
                className="rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-slate-500 transition"
              >
                Free 플랜으로 가입
              </Link>
              <Link
                href="/membership"
                className="rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-slate-500 transition"
              >
                플랜 보기
              </Link>
            </div>
          </div>
        )}

        {/* 1. 카테고리 탭 선택 (교육 vs 공학) */}
        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => handleSelectCategory("engineering")}
            className={`flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-all ${
              selectedCategory === "engineering"
                ? "border-cyan-500 bg-gradient-to-r from-cyan-950/40 to-slate-900 ring-1 ring-cyan-500/50 shadow-lg shadow-cyan-500/10"
                : "border-slate-800 bg-slate-900/40 hover:border-slate-700"
            }`}
          >
            <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
              selectedCategory === "engineering" ? "bg-cyan-500/20 text-cyan-400" : "bg-slate-800 text-slate-400"
            }`}>
              <Cpu className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">공학 카테고리</p>
              <p className="text-xs text-slate-400 mt-0.5">기계, 항공, 반도체, AI 등 내부 메커니즘 중심</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelectCategory("education")}
            className={`flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-all ${
              selectedCategory === "education"
                ? "border-indigo-500 bg-gradient-to-r from-indigo-950/40 to-slate-900 ring-1 ring-indigo-500/50 shadow-lg shadow-indigo-500/10"
                : "border-slate-800 bg-slate-900/40 hover:border-slate-700"
            }`}
          >
            <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
              selectedCategory === "education" ? "bg-indigo-500/20 text-indigo-400" : "bg-slate-800 text-slate-400"
            }`}>
              <GraduationCap className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">교육 카테고리</p>
              <p className="text-xs text-slate-400 mt-0.5">수능, 고등과정, 수학, 물리, 대학 전공 지식</p>
            </div>
          </button>
        </div>

        {/* 2. 세부 분야 선택 알약 버튼들 */}
        {activeCategoryGroup && (
          <div className="mb-6 flex flex-wrap gap-2">
            {activeCategoryGroup.items.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => handleSelectSubcategory(sub.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold border transition ${
                  selectedSubcategory === sub.id
                    ? "border-cyan-400 bg-cyan-500/10 text-cyan-300 ring-1 ring-cyan-500/30"
                    : "border-slate-800 bg-slate-900/40 text-slate-400 hover:border-slate-700 hover:text-white"
                }`}
              >
                {sub.name}
              </button>
            ))}
          </div>
        )}

        {/* 3. 바이럴 후킹 추천 알약 */}
        {activeSubcategory && activeSubcategory.recommendedHooks.length > 0 && (
          <div className="mb-6 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4">
            <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5 mb-2">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              추천 1~3초 바이럴 후킹 문장 (클릭 시 제목에 적용)
            </span>
            <div className="flex flex-wrap gap-2">
              {activeSubcategory.recommendedHooks.map((hk, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setTitle(hk);
                    void generatePlan({ topic: hk });
                  }}
                  className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-300 hover:border-indigo-500 hover:text-indigo-300 transition text-left"
                >
                  &ldquo;{hk}&rdquo;
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 4. 입력 폼 */}
        <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 sm:p-8 backdrop-blur-xl space-y-6">
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-300">
              프로젝트 제목 / 주제 (사용자 직접 입력 가능)
            </label>
            <input
              type="text"
              value={title}
              maxLength={100}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="예: 4행정 엔진 실린더 폭발의 원리"
              disabled={status === "generating"}
              className="w-full rounded-xl border border-slate-700 bg-slate-800/60 px-4 py-3 text-sm text-white placeholder-slate-500 focus:border-cyan-500 outline-none"
            />
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-300">
                나레이션 스크립트 (줄바꿈 단위로 문장이 분할됩니다)
              </label>
              {planLoading ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  AI가 주제와 대본을 쓰는 중...
                </span>
              ) : (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void generatePlan({ fresh: true })}
                    disabled={status === "generating"}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:text-cyan-300 transition"
                  >
                    <Sparkles className="h-3 w-3" />
                    새 주제 + 대본 생성
                  </button>
                  <button
                    type="button"
                    onClick={() => void generatePlan({ topic: title })}
                    disabled={status === "generating"}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-200 transition"
                  >
                    <RefreshCw className="h-3 w-3" />
                    대본 다시 쓰기
                  </button>
                </div>
              )}
            </div>
            <textarea
              rows={8}
              value={script}
              maxLength={1500}
              onChange={(e) => setScript(e.target.value)}
              placeholder="나레이션 스크립트를 입력하세요..."
              disabled={status === "generating" || planLoading}
              className="w-full rounded-2xl border border-slate-700 bg-slate-800/60 p-4 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 outline-none font-sans leading-relaxed"
            />
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
              <span>{script.length}자 · 약 {Math.round(estimateSpeechSeconds(script))}초 분량</span>
              <span>브라우저 렌더 · 예상 {estimateDuration(script)}초 · 나레이션 음성 포함</span>
            </div>
            {planWarning ? (
              <p className="mt-1.5 text-[11px] text-amber-400/80">{planWarning}</p>
            ) : planSource === "llm" ? (
              <p className="mt-1.5 text-[11px] text-cyan-400/70">
                AI가 이 분야에 맞춰 주제와 대본을 생성했습니다. 마음에 안 들면 &ldquo;새 주제 + 대본 생성&rdquo;을 눌러 다시 만드세요.
              </p>
            ) : null}
          </div>

          {/* 파이프라인 시작 버튼 */}
          <button
            onClick={handleGenerate}
            disabled={
              status === "generating" ||
              !script.trim() ||
              !title.trim() ||
              !user ||
              (credits ? credits.remainingCredits <= 0 : false)
            }
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-indigo-500 to-cyan-500 py-4 text-base font-bold text-white shadow-xl shadow-indigo-600/25 hover:brightness-110 active:scale-[0.98] transition disabled:opacity-50"
          >
            {status === "generating" ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                영상 제작 진행 중... ({elapsed}초)
              </>
            ) : !user ? (
              <>
                <AlertCircle className="h-5 w-5" />
                로그인하고 영상 만들기
              </>
            ) : credits && credits.remainingCredits <= 0 ? (
              <>
                <AlertCircle className="h-5 w-5" />
                크레딧을 충전하고 만들기
              </>
            ) : (
              <>
                <Zap className="h-5 w-5" />
                영상 만들기 · 1회 차감
              </>
            )}
          </button>
          <p className="text-center text-[11px] text-slate-500 sm:text-xs">
            {user
              ? `생성 1편당 1크레딧이 차감됩니다 · 이번 달 잔여 ${credits?.remainingCredits ?? 0}회`
              : "로그인 후 이용할 수 있습니다 · Free 플랜은 월 5회 제공"}
          </p>
        </div>

        {/* 5. 생성 진행 상태 */}
        {status === "generating" && (
          <div className="mt-8 rounded-3xl border border-indigo-500/30 bg-slate-900/60 p-6 backdrop-blur-xl">
            <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-cyan-400" />
              브라우저에서 영상 렌더링 중... ({elapsed}초)
            </h3>

            <div className="space-y-3">
              <StepRow
                label="대본 문장별 3D 모델과 카메라 동선 구성"
                active={elapsed < 2}
                done={elapsed >= 2}
              />
              <StepRow
                label="블룸 그레이드·방송용 자막 합성"
                active={elapsed >= 2}
                done={false}
              />
            </div>

            <p className="mt-4 text-xs text-slate-400">{progress}</p>
          </div>
        )}

        {/* 에러 박스 */}
        {status === "error" && (
          <div className="mt-8 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6">
            <div className="flex items-center gap-2 text-rose-400 font-bold mb-2">
              <AlertCircle className="h-5 w-5" />
              <span>오류 발생</span>
            </div>
            <p className="text-xs text-rose-300 whitespace-pre-wrap">{error}</p>
            {error.includes("크레딧") && (
              <Link
                href="/membership"
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition"
              >
                멤버십 크레딧 충전하러 가기
              </Link>
            )}
          </div>
        )}

        {/* 6. 최종 완성 결과 및 프리뷰 */}
        {status === "success" && result && (
          <div className="mt-8 rounded-3xl border border-emerald-500/40 bg-slate-900/80 p-6 sm:p-8 backdrop-blur-xl">
            <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-6">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-400 border border-emerald-500/20 mb-2">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  브라우저 렌더 완료 ({elapsed}초 소요)
                </div>
                <h3 className="text-xl font-bold text-white">실제 영상 파일이 생성되었습니다</h3>
              </div>

              {/* 품질 검증 통과 뱃지 */}
              <div className="flex items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-950/20 px-3.5 py-2 text-xs font-semibold text-cyan-300">
                <ShieldCheck className="h-4 w-4 text-cyan-400" />
                <span>{result.qualityReport}</span>
              </div>
            </div>

            <div className="grid gap-8 lg:grid-cols-2 items-center">
              {/* 세로 비디오 플레이어 */}
              {result.video && (
                <div className="relative mx-auto w-full max-w-[320px] overflow-hidden rounded-2xl border border-slate-700 bg-black shadow-2xl">
                  <video
                    ref={videoRef}
                    src={result.video}
                    controls
                    autoPlay
                    playsInline
                    preload="metadata"
                    className="w-full"
                    style={{ aspectRatio: "9/16" }}
                  />
                </div>
              )}

              <div className="space-y-4">
                <div className="rounded-2xl border border-slate-800 bg-slate-950 p-5 space-y-2">
                  <p className="text-xs font-semibold text-slate-400">적용된 스펙</p>
                                      <p className="text-sm font-semibold text-white sm:text-xs sm:font-normal sm:text-slate-300">· 포맷: {result.format} · 720×1280 (9:16 세로형)</p>
                  <p className="text-xs text-slate-300">· 길이: 약 {result.durationSec}초 · 나레이션/앰비언트 사운드 포함</p>
                  <p className="text-xs text-slate-300">· 비주얼: 3D 스튜디오 모델 · 5막 카메라 무빙 · 블룸 그레이드</p>
                  <p className="text-xs text-slate-300">· 자막: 방송용 굵은 자막(어절 단위 전환) + 숫자 하이라이트</p>
                </div>

                <div className="grid gap-3">
                  {result.video && (
                    <a
                      href={result.video}
                      download={`${title.replace(/[\\/:*?"<>|]+/g, "_").trim().slice(0, 60) || "shorts"}.${
                        result.format.includes("mp4") ? "mp4" : "webm"
                      }`}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 py-3.5 text-sm font-bold text-white shadow-lg hover:brightness-110 active:scale-[0.98] transition"
                    >
                      <Download className="h-4 w-4" />
                      {result.format.includes("mp4") ? "MP4" : "WebM"} 영상 다운로드
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function StepRow({
  label,
  active,
  done,
}: {
  label: string;
  active: boolean;
  done: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      {done ? (
        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
      ) : active ? (
        <Loader2 className="h-4 w-4 animate-spin text-cyan-400 shrink-0" />
      ) : (
        <div className="h-4 w-4 rounded-full border border-slate-700 shrink-0" />
      )}
      <span
        className={`text-xs ${
          done
            ? "text-emerald-300"
            : active
            ? "text-white font-semibold"
            : "text-slate-500"
        }`}
      >
        {label}
      </span>
    </div>
  );
}
