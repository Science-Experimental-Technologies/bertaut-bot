export const ids = {
  ticketOpen: 'ticket_open',
  verifyStart: 'verify_start',
  ticketClose: 'ticket_close',
  ticketCloseConfirm: 'ticket_close_confirm',
  ticketCloseCancel: 'ticket_close_cancel',
} as const;

export type CustomId = (typeof ids)[keyof typeof ids];
