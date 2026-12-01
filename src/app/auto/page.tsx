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
import { RenderModeSelector, type RenderMode } from "@/components/RenderModeSelector";
import { AI_VIDEO_EXPECTED_COST_USD, AI_VIDEO_TOTAL_DURATION_SEC } from "@/lib/ai-video-config";
import { renderSeedanceVideo } from "@/lib/ai-video-client";
import { CATEGORIES } from "@/lib/categories";
import { generateScriptTemplate } from "@/lib/script-generator";
import {
  BROWSER_VIDEO_SPEC,
  inspectBrowserVideo,
  renderBrowserVideo,
} from "@/lib/browser-video";

type PipelineStatus = "idle" | "generating" | "success" | "error";

interface PipelineResult {
  video: string;
  durationSec: number;
  format: string;
  provenance: string;
  qualityPassed: boolean;
  qualityReport: string;
}

function estimateDuration(script: string) {
  return Math.max(12, Math.min(60, Math.ceil(script.length / 5)));
}

export default function AutoPage() {
  const [user, setUser] = useState<any>(null);
  const [selectedCategory, setSelectedCategory] = useState<"education" | "engineering">("engineering");
  const [renderMode, setRenderMode] = useState<RenderMode>("local3d");
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>("civil-structural");
  const [title, setTitle] = useState("아파트 공사장에서 쿵쿵 소리가 사라진 이유");
  const [script, setScript] = useState("");
  const [status, setStatus] = useState<PipelineStatus>("idle");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<PipelineResult | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval>>();
  const videoRef = useRef<HTMLVideoElement>(null);

  const activeCategoryGroup = CATEGORIES.find((c) => c.id === selectedCategory);
  const activeSubcategory = activeCategoryGroup?.items.find((i) => i.id === selectedSubcategory);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        if (data.authenticated) setUser(data.user);
      })
      .catch(() => {});

    // 초기 대본 생성
    handleAutoGenerateScript();

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 마운트 시 1회만 초기화하기 위한 의도된 의존성 생략
  }, []);

  useEffect(() => {
    return () => {
      if (result?.video) URL.revokeObjectURL(result.video);
    };
  }, [result?.video]);

  // 카테고리 전환 시 기본 세부항목 선택
  function handleSelectCategory(catId: "education" | "engineering") {
    setSelectedCategory(catId);
    const grp = CATEGORIES.find((c) => c.id === catId);
    if (grp && grp.items.length > 0) {
      setSelectedSubcategory(grp.items[0].id);
      loadSubcategoryDefaults(catId, grp.items[0].id);
    }
  }

  function handleSelectSubcategory(subId: string) {
    setSelectedSubcategory(subId);
    loadSubcategoryDefaults(selectedCategory, subId);
  }

  function loadSubcategoryDefaults(catId: string, subId: string) {
    const res = generateScriptTemplate({
      category: catId,
      subcategory: subId,
      targetDurationSec: 50,
    });
    setTitle(res.title);
    setScript(res.narrationScript);
  }

  function handleAutoGenerateScript(customTopic = title) {
    const res = generateScriptTemplate({
      category: selectedCategory,
      subcategory: selectedSubcategory,
      customTopic,
      targetDurationSec: 50,
    });
    setScript(res.narrationScript);
  }

  async function handleGenerate() {
    if (!script.trim() || !title.trim()) return;

    setStatus("generating");
    setError("");
    setResult(null);
    setElapsed(0);

    const startTime = Date.now();
    timerRef.current = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startTime) / 1000));
    }, 1000);

    if (renderMode === "ai1080" && process.env.NODE_ENV !== "development") {
      if (timerRef.current) clearInterval(timerRef.current);
      setStatus("error");
      setError("AI 유료 영상 생성은 프로덕션에서 비활성화되어 있습니다.");
      return;
    }

    const durationSec = renderMode === "ai1080"
      ? AI_VIDEO_TOTAL_DURATION_SEC
      : estimateDuration(script.trim());
    setProgress(
      renderMode === "ai1080"
        ? "현재 Gateway 요금을 확인한 뒤 AI 클립을 생성합니다..."
        : "주제별 3D 장면과 시네마틱 조명을 초기화하는 중...",
    );

    try {
      const blob = renderMode === "ai1080"
        ? await renderSeedanceVideo({
            script: script.trim(),
            title: title.trim(),
            category: selectedCategory,
            onProgress: setProgress,
          })
        : await renderBrowserVideo({
            script: script.trim(),
            title: title.trim(),
            category: selectedCategory,
            engineeringSubcategory: selectedSubcategory,
            durationSec,
            onProgress: (progress) => {
              setProgress(`3D 장면 렌더링·영상 인코딩 중... ${Math.round(progress * 100)}%`);
            },
          });
      const metadata = await inspectBrowserVideo(blob);
      const durationMatches = Math.abs(metadata.durationSec - durationSec) <= 2;
      const qualityPassed =
        metadata.width === BROWSER_VIDEO_SPEC.width &&
        metadata.height === BROWSER_VIDEO_SPEC.height &&
        durationMatches;

      if (!qualityPassed) {
        throw new Error(
          `영상 품질 검증 실패: ${metadata.width}×${metadata.height}, ${metadata.durationSec.toFixed(1)}초`,
        );
      }

      const video = URL.createObjectURL(blob);
      const verifiedDuration = metadata.durationSec;

      setResult({
        video,
        durationSec: Math.round(verifiedDuration),
        format: blob.type || "video/webm",
        provenance: renderMode === "ai1080"
          ? "Seedance v1.0 Pro Fast · 3개 AI 클립 · 1080p WebM 합성"
          : selectedCategory === "engineering"
            ? "WebGL 시네마틱 3D 장면 & 신디사이저 사운드트랙"
            : "3D 교육 시각화 & 신디사이저 사운드트랙",
        qualityPassed,
        qualityReport: `재생·출력 규격 확인 · ${metadata.width}×${metadata.height} · ${verifiedDuration}초 · ${(blob.size / (1024 * 1024)).toFixed(1)} MB`,
      });
      setStatus("success");
      setProgress("완료되었습니다!");
    } catch (err: any) {
      setError(err.message || "영상 파이프라인 처리 중 오류가 발생했습니다.");
      setStatus("error");
    } finally {
      if (timerRef.current) clearInterval(timerRef.current);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-24">
      <Header />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-8 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white transition"
          >
            <ArrowLeft className="h-4 w-4" />
            홈으로 돌아가기
          </Link>

          {user && (
            <div className="flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/60 px-3.5 py-1 text-xs">
              <span className="text-slate-400">잔여 횟수:</span>
              <span className="font-bold text-cyan-400">
                {Math.max(0, user.monthlyLimit - user.usedCredits) + user.bonusCredits}회
              </span>
              <Link href="/membership" className="text-indigo-400 font-semibold hover:underline ml-1">
                충전
              </Link>
            </div>
          )}
        </div>

        {/* 상단 타이틀 */}
        <div className="mb-8">
          <div className="mb-2.5 inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-4 py-1 text-xs font-semibold text-cyan-300">
            <Zap className="h-3.5 w-3.5 text-cyan-400" />
            시네마틱 3D 렌더링
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            3D 과학 & 공학 메커니즘 숏츠 제작기
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            주제에 맞춘 실시간 3D 장면, 건설 현장 컷어웨이, 시네마틱 조명과 한국어 자막으로 9:16 쇼츠를 렌더링합니다.
          </p>
        </div>

        <RenderModeSelector
          value={renderMode}
          onChange={setRenderMode}
          aiAvailable={process.env.NODE_ENV === "development"}
        />

        {/* 1. 카테고리 탭 선택 (교육 vs 공학) */}
        <div className="mb-6 grid grid-cols-2 gap-3">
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
              추천 1~3초 바이럴 후킹 문장
            </span>
            <div className="flex flex-wrap gap-2">
              {activeSubcategory.recommendedHooks.map((hk, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setTitle(hk);
                    handleAutoGenerateScript(hk);
                  }}
                  className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-300 hover:border-indigo-500 hover:text-indigo-300 transition text-left"
                >
                  &ldquo;{hk}&rdquo;
                </button>
              ))}
            </div>
          </div>
        )}

        {activeSubcategory && (
          <div className="mb-6 rounded-2xl border border-cyan-500/20 bg-slate-900/40 p-4">
            <span className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
              <Layers className="h-3.5 w-3.5 text-cyan-400" />
              주제별 영상 아이디어 · 선택하면 해당 주제의 상세 대본이 만들어집니다
            </span>
            <div className="flex flex-wrap gap-2">
              {activeSubcategory.sampleTopics.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => {
                    setTitle(topic);
                    handleAutoGenerateScript(topic);
                  }}
                  className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-left text-xs text-slate-300 transition hover:border-cyan-500 hover:text-cyan-300"
                >
                  {topic}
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
              placeholder="예: 소음과 진동을 줄이는 말뚝 기초 공법"
              disabled={status === "generating"}
              className="w-full rounded-xl border border-slate-700 bg-slate-800/60 px-4 py-3 text-sm text-white placeholder-slate-500 focus:border-cyan-500 outline-none"
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-300">
                상세 해설 대본 (문장마다 자막 장면이 바뀌며, 현재 렌더는 음성 없이 자막과 음악을 제공합니다)
              </label>
              <button
                type="button"
                onClick={() => handleAutoGenerateScript()}
                disabled={status === "generating"}
                className="inline-flex items-center gap-1 text-xs font-medium text-cyan-400 hover:text-cyan-300 transition"
              >
                <RefreshCw className="h-3 w-3" />
                대본 템플릿 다시 생성
              </button>
            </div>
            <textarea
              rows={8}
              value={script}
              maxLength={1500}
              onChange={(e) => setScript(e.target.value)}
              placeholder="나레이션 스크립트를 입력하세요..."
              disabled={status === "generating"}
              className="w-full rounded-2xl border border-slate-700 bg-slate-800/60 p-4 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-cyan-500 outline-none font-sans leading-relaxed"
            />
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
              <span>{script.length}자 · 영상 약 {estimateDuration(script)}초</span>
              <span>실시간 3D 렌더 · 예상 {estimateDuration(script)}초 · 나레이션 TTS 없음 · 신디사이저 배경음 포함</span>
            </div>
          </div>

          {/* 파이프라인 시작 버튼 */}
          <button
            onClick={handleGenerate}
            disabled={status === "generating" || !script.trim() || !title.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-indigo-500 to-cyan-500 py-4 text-base font-bold text-white shadow-xl shadow-indigo-600/25 hover:brightness-110 active:scale-[0.98] transition disabled:opacity-50"
          >
              {status === "generating" ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  영상 제작 진행 중... ({elapsed}초)
                </>
              ) : (
                <>
                  <Zap className="h-5 w-5" />
                  {renderMode === "ai1080"
                    ? `AI 영상 생성 · 예상 $${AI_VIDEO_EXPECTED_COST_USD.toFixed(2)}`
                    : "시네마틱 3D 쇼츠 렌더링 (WebM)"}
                </>
              )}
          </button>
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
                label={renderMode === "ai1080" ? "AI 영상 클립 3개 생성" : "주제에 맞는 3D 장면과 재질 렌더링"}
                active={elapsed < 2}
                done={elapsed >= 2}
              />
              <StepRow
                label={renderMode === "ai1080" ? "1080p 영상 연결·한국어 자막·오디오 합성" : "카메라 움직임·한국어 자막·오디오 합성"}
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
                  {renderMode === "ai1080" ? "AI 영상 합성 완료" : "3D 렌더 완료"} ({elapsed}초 소요)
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
                    className="w-full"
                    style={{ aspectRatio: "9/16" }}
                  />
                </div>
              )}

              <div className="space-y-4">
                <div className="rounded-2xl border border-slate-800 bg-slate-950 p-5 space-y-2">
                  <p className="text-xs font-semibold text-slate-400">적용된 스펙</p>
                  <p className="text-xs text-slate-300">· 포맷: {renderMode === "ai1080" ? "AI 합성" : "3D"} {result.format} · {BROWSER_VIDEO_SPEC.width}×{BROWSER_VIDEO_SPEC.height} · {BROWSER_VIDEO_SPEC.frameRate}fps · 10Mbps 인코딩 목표</p>
                  <p className="text-xs text-slate-300">· 길이: 약 {result.durationSec}초 · 문장별 자막 · 나레이션 TTS 없음 · 신디사이저 배경음 포함</p>
                  <p className="text-xs text-slate-300">· 비주얼: {renderMode === "ai1080" ? "Seedance AI 장면 3개, 한국어 자막 합성" : "주제별 3D 컷어웨이, 재질 텍스처, 시네마틱 카메라"}</p>
                  <p className="text-xs text-slate-300">· 자막: 바이럴 임팩트 하이라이트 텍스트</p>
                </div>

                <div className="grid gap-3">
                  {result.video && (
                    <a
                      href={result.video}
                      download={`${title.replace(/[\\/:*?"<>|]+/g, "_").trim().slice(0, 60) || "shorts"}.webm`}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 py-3.5 text-sm font-bold text-white shadow-lg hover:brightness-110 active:scale-[0.98] transition"
                    >
                      <Download className="h-4 w-4" />
                      WebM 영상 다운로드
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
