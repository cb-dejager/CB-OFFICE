export const MAIL_STATUSES = ["CREATED", "PRINTED", "READY_FOR_PICKUP", "DISPATCHED", "RETURNED", "CANCELLED"] as const;
export type MailStatus = (typeof MAIL_STATUSES)[number];

/** CANCELLED is only possible while the letter is still in the building. */
const NEXT: Record<MailStatus, readonly MailStatus[]> = {
  CREATED: ["PRINTED", "CANCELLED"],
  PRINTED: ["READY_FOR_PICKUP", "CANCELLED"],
  READY_FOR_PICKUP: ["DISPATCHED", "CANCELLED"],
  DISPATCHED: ["RETURNED"],
  RETURNED: [],
  CANCELLED: [],
};

export const canMove = (from: MailStatus, to: MailStatus) => NEXT[from].includes(to);
