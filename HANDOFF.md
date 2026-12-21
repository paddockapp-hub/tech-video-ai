# 작업 인계 — 2026-12-08 밤

## 지금 상태 한 줄

Vercel 앱(`https://tech-video-ai.vercel.app`)은 배포 완료입니다. Lovable 앱(`paddockapp-hub/tech-video-ai1`)은 푸시 완료했고, 대본·TTS API는 기본으로 Vercel 주소를 호출합니다(`VITE_STUDIO_API_URL`로 변경 가능). Lovable 사이트 반영은 Lovable에서 Publish해야 합니다.

## 확인된 사실 (중요)

- Lovable 프로젝트 코드는 `paddockapp-hub/tech-video-ai1` 저장소입니다. 로컬 사본: `lovable-app/` (부모 저장소 git에는 올라가지 않게 무시 처리함).
- Lovable 앱은 **전부 브라우저에서 도는 정적 SPA**입니다. 그래서 로그인·크레딧·LLM은 Supabase(이미 연결됨)로 처리합니다.
- Lovable 배포 사이트 `tech-video-ai.lovable.app`은 정적 SPA라 `/api/...` 경로가 없습니다(404). 그래서 앱의 API 호출은 Vercel 주소를 씁니다.

## 이번에 코드로 넣은 것 (`lovable-app/`)

| 파일 | 내용 |
| --- | --- |
| `supabase/migrations/20261208190000_accounts_and_credits.sql` | `profiles`·`credit_events`, 가입 시 5크레딧, 매월 5크레딧 자동 지급, `credit_action(reserve/settle/refund)` 원자 처리, `episodes`를 사용자 소유로 제한 |
| `supabase/functions/script-gen/index.ts` | NVIDIA NIM으로 한국어 주제 + 5막 대본 생성(JSON 강제, 검증·정규화) |
| `supabase/functions/tts-proxy/index.ts` | NVIDIA Magpie TTS 우선(한글→KO 목소리), OpenAI 폴백 |
| `src/lib/auth.tsx`, `credits.ts`, `errors.ts` | Supabase 로그인 세션 + 크레딧 잔액 |
| `src/lib/scriptPlan.ts` | `script-gen` 호출 |
| `src/lib/generator.ts` | LLM 대본 → 5막 Scene 변환(`planToScript`), 한글 모티프 매핑, 한국어 낭독 속도, 55초, 오프라인 한국어 폴백(`localKoreanScript`) |
| `src/lib/tts.ts`, `voice.ts`, `captions.ts` | 운영 환경은 Edge Function으로 음성 요청, 한글 목소리/강조어 처리 |
| `src/App.tsx`, `components/AuthScreen.tsx` | 한국어 UI, 로그인 게이트, 크레딧 표시, "AI로 새 영상 만들기"(1크레딧) |
| `index.html`, `index.css`, `export/overlay2d.ts` | Noto Sans KR 추가(캡션 한글 표시) |

검사 결과: `npm run typecheck` 통과, `npm run build` 통과, 새로 만든 파일 `eslint` 오류 0.
브라우저에서 화면을 직접 보지는 못했습니다. 로그인·생성·렌더 동작도 아직 실측 전입니다.

## 내일 시작할 때 순서

1. `cd lovable-app && npm run dev`
   - `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`가 없으면 "로컬 모드"로 열립니다(로그인 없이 한국어 폴백 대본만). 로그인·크레딧·LLM 시험에는 이 두 값이 필요합니다.
2. `lovable-app/`에서 커밋 확인: `git log --oneline -3`
3. GitHub에 푸시: `git push origin main` (Lovable이 이 저장소를 받습니다)
4. Lovable 프로젝트(`1b635845-b13a-403e-b164-ba60d81eed4c`)에서 할 일
   - **Secrets**: `NVIDIA_API_KEY` 추가 (TTS와 대본 생성이 같이 씁니다)
   - 마이그레이션·`script-gen` 함수 배포 후 **Publish** 버튼
5. 배포 후 확인 3가지
   - `/` 에서 로그인 화면이 뜨는지
   - 가입 후 크레딧 5가 보이고 "AI로 새 영상 만들기"가 1 줄어드는지
   - 만든 영상의 음성이 한국어인지(예전엔 브라우저 음성으로 떨어짐)

## 남은 위험

- Lovable이 저장소를 받아 빌드할 때 `supabase/functions/script-gen`과 새 마이그레이션이 실제로 적용되는지 아직 확인하지 못했습니다. Publish 후 Supabase 대시보드의 함수·테이블 목록을 봐야 합니다.
- 무료 플랜 월 5크레딧은 `claim_monthly_credits()`가 로그인 시 실행되는 방식입니다.
- 결제(유료 크레딧 구매)는 아직 없습니다. 필요하면 다음 작업입니다.

## 참고 명령

```bash
cd lovable-app
npm run typecheck
npm run build
npm run lint          # 저장소에 원래 있던 오류(camera.ts 등)는 그대로 남아 있음
```
