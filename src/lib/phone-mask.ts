export const DEFAULT_PHONE_PREFIX = "+55 (79) ";

/** Format Brazilian numbers for display only. Leave explicit foreign country codes editable. */
export function maskParticipantPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (value.trimStart().startsWith("+") && !digits.startsWith("55")) return `+${digits.slice(0, 15)}`;
  if (!digits) return "";
  const hasCountry = digits.startsWith("55") && (value.trimStart().startsWith("+") || digits.length >= 12);
  const national = hasCountry ? digits.slice(2) : digits;
  if (!national) return "+55";
  if (national.length === 1) return `+55 (${national}`;
  const prefix = `+55 (${national.slice(0, 2)}) `;
  const number = national.slice(2, 11);
  const split = number.length === 9 ? 5 : 4;
  return prefix + (number.length > split ? `${number.slice(0, split)}-${number.slice(split)}` : number);
}

/** Count from the right so inserting punctuation or changing the DDD doesn't move the caret to the end. */
export function editParticipantPhone(previous: string, raw: string, cursor: number, inputType: string) {
  const tail = raw.slice(cursor).replace(/\D/g, "").length;
  const digits = raw.replace(/\D/g, "");
  let remaining = tail;
  let value = maskParticipantPhone(raw);
  if (inputType.startsWith("delete") && digits === previous.replace(/\D/g, "") && raw.length < previous.length) {
    // Backspacing over a separator should remove a digit instead of restoring the separator forever.
    const forward = inputType === "deleteContentForward";
    const index = digits.length - tail - (forward ? 0 : 1);
    if (index >= 0 && index < digits.length) {
      value = maskParticipantPhone(`+${digits.slice(0, index)}${digits.slice(index + 1)}`);
      if (forward) remaining--;
    }
  }
  let caret = value.length;
  while (caret > 0 && remaining > 0) {
    if (/\d/.test(value[--caret])) remaining--;
  }
  return { value, caret };
}
