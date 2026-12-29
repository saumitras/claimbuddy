/** An Indian mobile number as we store it: 91 and ten digits. Null for anything else. */
export function indianMobile(text: string): string | null {
  const d = text.replace(/\D/g, "").replace(/^0+/, "");
  const ten = d.length === 12 && d.startsWith("91") ? d.slice(2) : d;
  return /^[6-9]\d{9}$/.test(ten) ? `91${ten}` : null;
}
export const e164 = (stored: string) => (stored.startsWith("+") ? stored : `+${stored}`);
