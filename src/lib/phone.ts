// Customers sign in with an Egyptian mobile number; auth needs an email, so each number maps to one synthetic address.
export const PHONE_EMAIL_DOMAIN = "phone.epic-photo.app";

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** Returns the number as 01XXXXXXXXX, or null when it is not a valid Egyptian mobile number. */
export function normalizePhone(input: string): string | null {
  let digits = "";
  for (const ch of input) {
    const arabic = ARABIC_DIGITS.indexOf(ch);
    if (arabic >= 0) digits += String(arabic);
    else if (ch >= "0" && ch <= "9") digits += ch;
  }
  if (digits.startsWith("0020")) digits = digits.slice(4);
  else if (digits.startsWith("20") && digits.length === 12) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith("1")) digits = `0${digits}`;
  return /^01[0125]\d{8}$/.test(digits) ? digits : null;
}

export function phoneToEmail(phone: string): string {
  return `${phone}@${PHONE_EMAIL_DOMAIN}`;
}

export function emailToPhone(email: string | null | undefined): string | null {
  if (!email) return null;
  const suffix = `@${PHONE_EMAIL_DOMAIN}`;
  return email.endsWith(suffix) ? email.slice(0, -suffix.length) : null;
}

/** Gmail ignores case and dots in the local part, so compare addresses in this form. */
export function canonicalEmail(email: string): string {
  const trimmed = email.trim().toLowerCase().replace(/\s+/g, "");
  const at = trimmed.lastIndexOf("@");
  if (at < 0) return trimmed;
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  if (domain === "gmail.com" || domain === "googlemail.com") {
    return `${local.split("+")[0]!.replace(/\./g, "")}@gmail.com`;
  }
  return trimmed;
}
