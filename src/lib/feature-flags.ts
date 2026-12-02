import {
  isServerlessEnvironment,
  withEnvBankOverrides,
  type BankConfigView,
} from "./db";
import { isPersistentDatabaseConfigured } from "./db-persistence";

export const PAYMENT_DISABLED_MESSAGE = "결제 기능은 아직 오픈 전입니다.";
export const BANK_TRANSFER_DISABLED_MESSAGE =
  "계좌이체는 실제 계좌와 영구 저장소가 확인된 운영 환경에서만 이용할 수 있습니다.";

export type BankTransferConfig = BankConfigView;

const PLACEHOLDER_TEXT = /(테스트|예시|example|sample|placeholder|dummy)/i;
const EXAMPLE_ACCOUNT = "100012345678";

function isUsableAccountNumber(value: string): boolean {
  const compact = value.replace(/[\s-]/g, "");
  if (compact.length < 6) return false;
  if (/^(\d)\1+$/.test(compact)) return false;
  if (compact === EXAMPLE_ACCOUNT) return false;
  return !PLACEHOLDER_TEXT.test(value);
}

export function arePaymentsEnabled(): boolean {
  return false;
}

// 서버리스 인스턴스의 /tmp JSON은 재기동 시 사라지므로 입금 기록을 보관할 수 없다.
export function hasDurableStorage(): boolean {
  return !isServerlessEnvironment || isPersistentDatabaseConfigured();
}

export function canUseManualBankTransfer(options: {
  enabledByEnv: boolean;
  durableStorage: boolean;
  config: BankTransferConfig;
}): boolean {
  const { enabledByEnv, durableStorage, config } = options;
  return (
    enabledByEnv &&
    durableStorage &&
    Boolean(config.bankName) &&
    isUsableAccountNumber(config.accountNumber) &&
    Boolean(config.accountHolder) &&
    !PLACEHOLDER_TEXT.test(config.accountHolder)
  );
}

export function isManualBankTransferEnabled(config: BankTransferConfig): boolean {
  return canUseManualBankTransfer({
    enabledByEnv: process.env.BANK_TRANSFER_ENABLED === "true",
    durableStorage: hasDurableStorage(),
    config: withEnvBankOverrides(config),
  });
}
