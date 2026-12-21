import { z } from "zod";

// Addresses are editable, unverified draft data, not fulfilment approval.
// Preserve line breaks, reject other controls to avoid hidden characters in print.
const address = z.string().max(1000).refine((value) => !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value));
export const draftAddressSchema = z.object({ senderAddress: address, recipientAddress: address }).strict();
export const updateDraftAddressSchema = draftAddressSchema.extend({ revision: z.number().int().min(1).max(2_147_483_646) }).strict();
