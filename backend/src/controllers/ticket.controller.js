import asyncHandler from '../utils/asyncHandler.util.js';
import { ok, created, AppError } from '../utils/response.util.js';
import * as svc from '../services/ticket.service.js';

export const createTicketHandler = asyncHandler(async (req, res) => {
  const userId = req.user?.id || null;
  const result = await svc.createTicket(req.body, userId);
  return created(res, result, 'ticket created');
});

export const myTicketsHandler = asyncHandler(async (req, res) => {
  const items = await svc.listMyTickets(req.user?.id);
  return ok(res, items, 'my tickets');
});

export const unreadTicketsCountHandler = asyncHandler(async (req, res) => {
  const unread = await svc.countMyUnreadTickets(req.user?.id);
  return ok(res, { unread }, 'unread tickets');
});

export const getMyTicketHandler = asyncHandler(async (req, res) => {
  const ticket = await svc.getTicketForUser(req.user?.id, req.params.id);
  return ok(res, ticket, 'ticket');
});

// GET /tickets/:id for the owner (used by clients calling /api/tickets/:id).
// Unknown ids fall back to the public tracking-code lookup.
export const getTicketByIdOrTrackingCodeHandler = asyncHandler(async (req, res) => {
  const value = req.params.tracking_code || req.params.id;
  if (req.user?.id) {
    try {
      const ticket = await svc.getTicketForUser(req.user.id, value);
      return ok(res, ticket, 'ticket');
    } catch (error) {
      if (error?.status !== 404) throw error;
    }
  }
  const ticket = await svc.getTicketByTrackingCode(value);
  return ok(res, ticket, 'ticket');
});

export const addMessageHandler = asyncHandler(async (req, res) => {
  if (!req.user?.id) throw new AppError(401, 'UNAUTHORIZED', 'برای ارسال پاسخ وارد حساب شوید');
  const ticket = await svc.getTicketForUser(req.user.id, req.params.id);
  if (ticket.status === 'closed') throw new AppError(400, 'TICKET_CLOSED', 'این تیکت بسته شده است و امکان ارسال پاسخ جدید وجود ندارد');
  const msg = await svc.addMessageToTicket(req.params.id, req.body, 'User', req.user.id);
  return created(res, msg, 'message added');
});

export const closeMyTicketHandler = asyncHandler(async (req, res) => {
  if (!req.user?.id) throw new AppError(401, 'UNAUTHORIZED', 'برای بستن تیکت وارد حساب شوید');
  const ticket = await svc.closeTicket({ ticketId: req.params.id, actor: req.user, isAdmin: false });
  return ok(res, svc.serializeTicket({ ...ticket, messages: [] }), 'ticket closed');
});
