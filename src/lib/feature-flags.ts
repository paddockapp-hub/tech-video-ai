import { isServerlessEnvironment } from "./db";

export const PAYMENT_DISABLED_MESSAGE = "결제 기능은 아직 오픈 전입니다.";
export const BANK_TRANSFER_DISABLED_MESSAGE =
  "계좌이체는 실제 계좌와 저장소 설정이 완료된 운영 환경에서만 이용할 수 있습니다.";

export interface BankTransferConfig {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

export function arePaymentsEnabled(): boolean {
  return false;
}

export function isManualBankTransferEnabled(
  config: BankTransferConfig
): boolean {
  return (
    !isServerlessEnvironment &&
    process.env.BANK_TRANSFER_ENABLED === "true" &&
    Boolean(config.bankName.trim()) &&
    Boolean(config.accountNumber.trim()) &&
    Boolean(config.accountHolder.trim()) &&
    config.accountNumber !== "1000-1234-5678" &&
    config.accountHolder !== "주식회사 쇼츠메이킹"
  );
}
