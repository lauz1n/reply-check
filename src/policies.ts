export type Rule = { id: string; rule: string };

export const policies = {
  return: [
    { id: "window", rule: "Returns are accepted within 30 days of delivery." },
    { id: "condition", rule: "The item must be unused and in its original box." },
    { id: "refund-time", rule: "The refund arrives within 7 business days after the item gets back to the store." },
    { id: "shipping", rule: "The customer pays the return shipping." },
  ],
  damaged: [
    { id: "report", rule: "Damage must be reported within 5 days of delivery, with a photo." },
    { id: "choice", rule: "The customer chooses between a replacement and a full refund." },
    { id: "shipping", rule: "The store pays the return shipping of a damaged item." },
  ],
  cancel: [
    { id: "deadline", rule: "An order can be cancelled for free until it ships." },
    { id: "after-shipping", rule: "After it ships, the customer has to wait for it and make a normal return." },
    { id: "refund-time", rule: "The refund of a cancelled order arrives within 3 business days." },
  ],
} satisfies Record<string, Rule[]>;

export type PolicyName = keyof typeof policies;
