# ShortsMaking

Codex + Google Flow 워크플로우 기반 **공학/교육 쇼츠** 자동 제작 플랫폼입니다.

[YouTube 영상](https://youtu.be/xRed28mz4-s)에서 소개된 워크플로우를 웹 플랫폼으로 구현했습니다.

## 기능

- **대본 입력** → 음성 길이 기반 키프레임 수 자동 계산
- **Step 1**: 인포그래픽 없는 키프레임 이미지 프롬프트 생성
- **Step 2**: 인포그래픽 추가 이미지 프롬프트 생성
- **Step 3**: 모션 그래픽 영상 클립 프롬프트 생성
- **Step 4**: TTS 음성 생성 가이드 (Google Generate Speech)
- **Step 5**: 편집 가이드 + 클립 파일명 정렬
- **비용 계산기**: Google Flow 크레딧/원화 예측
- **전체 가이드 MD** 다운로드
- 리셀러 공략형 캡션: 첫 줄 42자 이내로 리셀러를 부르고, `#리셀 #리셀러 #중고리셀 #시세체크` 태그를 붙입니다

## 시작하기

```bash
npm install
npm run dev
```

브라우저에서 [http://localhost:3000](http://localhost:3000) 접속

## v0에서 이어서 작업하기

GitHub 저장소를 v0로 가져오는 클릭 순서, 기준 브랜치, 복사해서 쓸 첫 프롬프트는 [V0_START_HERE.md](V0_START_HERE.md)에 있습니다. v0의 **Publish**는 기준 브랜치에 PR을 병합하고 프로덕션 배포를 진행할 수 있으므로 프리뷰와 배포 대상을 확인한 후 사용하세요.

## 영상 생성 및 배포 조건

`/auto`는 브라우저 Canvas와 `MediaRecorder`로 제목·대본 자막과 신디사이저 사운드트랙이 포함된 720×1280 WebM 영상을 생성하고, 미리보기/다운로드, 영상 길이에 맞춘 SRT 파일, 리셀러 공략용 TikTok 캡션·해시태그 복사를 제공합니다. 대본은 현재 외부 LLM이 아닌 카테고리별 로컬 템플릿으로 생성되며, 샘플 주제(예: 차동기어, 터보팬, MOSFET, PID, 트랜스포머 어텐션, 미적분·물리·화학·경제)에 맞춘 설명과 분야별 도식을 사용합니다. 목록 밖의 자유 입력 주제는 일반 설명 템플릿으로 처리되므로 사실관계를 확인한 뒤 게시하세요. 영상의 도식은 Canvas 애니메이션이며 AI 생성 이미지나 실사 영상이 아닙니다. 음원은 게시 시 TikTok 앱에서 사용 권한과 현재 인기 순위를 직접 확인하도록 장르 검색어만 안내합니다. 영상은 사용자의 브라우저 안에서 만들어지며 서버 업로드나 크레딧 차감은 없습니다. 이 경로에는 실제 음성 합성, MP4 인코딩이 포함되지 않습니다. WebM 녹화가 가능한 최신 Chrome/Edge 등 데스크톱 브라우저를 사용하세요.

기존 `/api/auto-pipeline` Python/MoviePy 렌더링은 로컬 서버에서만 실행할 수 있으며 Vercel에서는 비활성화됩니다. Vercel의 JSON 파일 저장소는 인스턴스 간 공유·영구 보존되지 않으므로 계정 API는 503으로 fail-closed 처리됩니다. Vercel에 영구 데이터베이스를 연동하기 전에는 회원가입·로그인, 관리자 데이터 변경을 사용할 수 없습니다.

실결제 provider 연동은 없으며 Toss·카드·크레딧 구매 및 자동입금 확인/승인 API는 계속 차단됩니다. 계좌이체는 실제 계좌가 확인되고 영구 저장소가 연결된 배포에서만 신청·수동 관리자 승인할 수 있습니다. 기본 계좌 설정은 비어 있고, 예시 계좌 정보는 사용하지 않습니다.

운영 계좌는 저장소에 커밋하지 않고 배포 환경 변수로만 주입합니다.

| 환경 변수 | 역할 |
| --- | --- |
| `BANK_NAME` / `BANK_ACCOUNT_NUMBER` / `BANK_ACCOUNT_HOLDER` | `config.json`보다 우선하는 실제 입금 계좌 정보 |
| `BANK_TRANSFER_NOTICE` | 입금 자·입금 코드 안내 문구 |
| `BANK_TRANSFER_ENABLED=true` | 수동 계좌이체 신청/관리자 승인 열림 (실계좌·영구 저장소 조건과 AND) |
| `DATABASE_URL` | Neon Postgres 연결 문자열. 설정 시 `users/transfers/config/admin_logs/video_logs/credit_purchases/credit_transactions/openai_integrations` JSON 문서가 `shorts_db_documents` 테이블로 이관되어 Vercel에서도 유지됩니다. |

`DATABASE_URL` 없이 Vercel에 배포하면 `/tmp` JSON은 인스턴스마다 사라지므로 회원가입·로그인·계좌이체가 의도적으로 차단됩니다. 구매 전 운영자가 실제 계좌와 수동 입금 확인 절차를 검증해야 합니다. Vercel Git 연동이 배포를 담당합니다.

**Vercel 공개 출시 전 필수 작업:** `DATABASE_URL`(Neon)과 `JWT_SECRET`(32자 이상), `ADMIN_INITIAL_EMAIL`, `ADMIN_INITIAL_PASSWORD`(16자 이상), `BANK_*`를 Vercel 환경 변수에 설정하고, `npm run verify`로 게이트·캡션·렌더 검증을 통과시켜야 합니다. 테이블은 최초 요청 시 자동 생성됩니다. 관리자 계정은 설정된 환경 변수로 최초 한 번만 생성되며, 이후 요청마다 비밀번호를 덮어쓰지 않습니다. MP4/TTS가 필요한 경우 별도 렌더 워커와 영구 아티팩트 저장소도 구성해야 합니다. 브라우저 로컬 WebM 제작은 이 외부 연동 없이 제공됩니다.

현재 `tech-video-ai` Vercel 프로젝트에는 Neon 프로젝트의 별도 데이터베이스 `tech_video_ai`와 위 환경 변수가 preview·production 양쪽에 설정되어 있어, PR 브랜치 프리뷰에서 리셀러용 계좌이체 신청과 관리자 입금 승인이 실제로 동작합니다. `main`이 production으로 배포될 때 같은 값이 자동 주입됩니다.

## 워크플로우

1. 대본 작성 + TTS 음성 길이 입력
2. Google Flow에 Step 1 프롬프트 붙여넣기 → 키프레임 이미지 생성
3. Step 2 프롬프트 → 인포그래픽 이미지 생성
4. Step 3 프롬프트 → 4초 영상 클립 생성
5. Google Generate Speech로 TTS 음성 생성
6. CapCut/Premiere에서 편집 + Vrew 자막

## 기술 스택

- Next.js 16 (App Router)
- TypeScript
- Tailwind CSS
- LocalStorage (프로젝트 저장)

## OpenAI API (선택)

`/api/generate` 엔드포인트에 OpenAI API 키를 전달하면 GPT 기반 고품질 프롬프트 생성이 가능합니다.
