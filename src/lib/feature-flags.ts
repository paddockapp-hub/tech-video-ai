export const PAYMENT_DISABLED_MESSAGE = "결제 기능은 아직 오픈 전입니다.";

export function arePaymentsEnabled(): boolean {
  // No payment provider is integrated, so purchase flows must stay disabled.
  return false;
}
