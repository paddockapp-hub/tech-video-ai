import {
  arePaymentsEnabled,
  canUseManualBankTransfer,
  isManualBankTransferEnabled,
  type BankTransferConfig,
} from "../src/lib/feature-flags";
import { withEnvBankOverrides } from "../src/lib/db";

interface Check {
  name: string;
  passed: boolean;
  details: string;
}

const checks: Check[] = [];

function assert(name: string, passed: boolean, details: string) {
  checks.push({ name, passed, details });
  console.log(`${passed ? "PASS" : "FAIL"} · ${name} · ${details}`);
}

// 형식 검증 전용 가짜 값이며 실제 운영 계좌가 아니다.
const REAL_STYLE_ACCOUNT: BankTransferConfig = {
  bankName: "토스뱅크",
  accountNumber: "1000-0000-0001",
  accountHolder: "(주)표본회사",
  transferNotice: "",
};

const base = { enabledByEnv: true, durableStorage: true };

assert(
  "BANK_TRANSFER_ENABLED=false면 차단",
  canUseManualBankTransfer({ ...base, enabledByEnv: false, config: REAL_STYLE_ACCOUNT }) ===
    false,
  "환경 변수가 꺼져 있으면 계좌가 완전해도 차단"
);

assert(
  "완성된 계좌 + durable storage면 허용",
  canUseManualBankTransfer({ ...base, config: REAL_STYLE_ACCOUNT }) === true,
  `${REAL_STYLE_ACCOUNT.bankName} / ${REAL_STYLE_ACCOUNT.accountNumber}`
);

assert(
  "문서용 예시 계좌 1000-1234-5678은 차단",
  canUseManualBankTransfer({
    ...base,
    config: { ...REAL_STYLE_ACCOUNT, accountNumber: "1000-1234-5678" },
  }) === false,
  "예시 계좌 값으로는 신청을 받을 수 없음"
);

assert(
  "동일 숫자 반복 계좌는 차단",
  canUseManualBankTransfer({
    ...base,
    config: { ...REAL_STYLE_ACCOUNT, accountNumber: "000-0000-0000" },
  }) === false,
  "000-0000-0000"
);

assert(
  "계좌 자릿수가 짧으면 차단",
  canUseManualBankTransfer({
    ...base,
    config: { ...REAL_STYLE_ACCOUNT, accountNumber: "12-34" },
  }) === false,
  "12-34"
);

assert(
  "예금주가 테스트면 차단",
  canUseManualBankTransfer({
    ...base,
    config: { ...REAL_STYLE_ACCOUNT, accountHolder: "테스트예금주" },
  }) === false,
  "테스트예금주"
);

assert(
  "영구 저장소가 없으면 차단 (서버리스 + DATABASE_URL 미설정)",
  canUseManualBankTransfer({
    ...base,
    durableStorage: false,
    config: REAL_STYLE_ACCOUNT,
  }) === false,
  "/tmp JSON은 재기동 시 사라지므로 입금 기록 보관 불가"
);

const savedEnv = {
  BANK_NAME: process.env.BANK_NAME,
  BANK_ACCOUNT_NUMBER: process.env.BANK_ACCOUNT_NUMBER,
  BANK_ACCOUNT_HOLDER: process.env.BANK_ACCOUNT_HOLDER,
  BANK_TRANSFER_ENABLED: process.env.BANK_TRANSFER_ENABLED,
};

process.env.BANK_NAME = "토스뱅크";
process.env.BANK_ACCOUNT_NUMBER = "1000-0000-0002";
process.env.BANK_ACCOUNT_HOLDER = "(주)표본회사";
process.env.BANK_TRANSFER_ENABLED = "true";

const envResolved = withEnvBankOverrides({
  bankName: "",
  accountNumber: "",
  accountHolder: "",
  transferNotice: "입금 계좌는 운영자가 확인 후 안내합니다.",
});

assert(
  "환경 변수 계좌가 파일 설정을 덮어쓴다",
  envResolved.bankName === "토스뱅크" &&
    envResolved.accountNumber === "1000-0000-0002" &&
    envResolved.accountHolder === "(주)표본회사",
  JSON.stringify(envResolved)
);

assert(
  "저장소 계좌가 비어 있어도 환경 변수만으로 활성화된다",
  isManualBankTransferEnabled({
    bankName: "",
    accountNumber: "",
    accountHolder: "",
    transferNotice: "",
  }) === true,
  "BANK_* 환경 변수 주입 시 /membership에 실계좌 표시"
);

for (const [key, value] of Object.entries(savedEnv)) {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

assert(
  "Toss·카드·크레딧 자동 결제는 계속 차단",
  arePaymentsEnabled() === false,
  "자동 입금확인/카드 결제 API는 off 유지"
);

const failed = checks.filter((c) => !c.passed);
console.log(
  `\n${checks.length - failed.length}/${checks.length} passed${
    failed.length ? ` · FAILED: ${failed.map((f) => f.name).join(", ")}` : ""
  }`
);
process.exit(failed.length === 0 ? 0 : 1);
