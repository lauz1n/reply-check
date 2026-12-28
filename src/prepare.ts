export const limits = { customer: 4000, reply: 4000 };

const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });

export function splitSentences(text: string): string[] {
  return [...segmenter.segment(text)].map(({ segment }) => segment.trim()).filter(Boolean);
}

const personalData: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]"],
  [/\b\d(?:[ -]?\d){12,18}\b/g, "[card]"],
  [/\+?\(?\d{2,4}\)?[ -]\d{3,5}[ -]?\d{3,4}\b/g, "[phone]"],
];

/** The model doesn't need personal data to compare a reply with a rule, so it never gets any. */
export function mask(text: string): string {
  return personalData.reduce((masked, [pattern, label]) => masked.replace(pattern, label), text);
}

export function findInputProblem({ customer, reply }: { customer: string; reply: string }): string | null {
  if (!reply.trim()) return "The reply is empty.";
  if (reply.length > limits.reply) return `The reply is longer than ${limits.reply} characters.`;
  if (customer.length > limits.customer) return `The customer's message is longer than ${limits.customer} characters.`;
  return null;
}
