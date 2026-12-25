// Public business channels only. Never forward a conversation, address, document or order number.
export const supportSite = 'https://support.collabrains.nl';

export function businessContact() {
  const number = (raw?: string) => {
    const value = raw?.trim().replace(/[ ().-]/g, '') || '';
    return /^\+[1-9]\d{6,14}$/.test(value) ? value : null;
  };
  const phone = number(process.env.OFFICE_PHONE);
  const whatsapp = number(process.env.OFFICE_WHATSAPP);
  return {
    phone: phone ? `tel:${phone}` : null,
    whatsapp: whatsapp ? `https://wa.me/${whatsapp.slice(1)}` : null,
  };
}

export type OfficeContact = ReturnType<typeof businessContact>;
