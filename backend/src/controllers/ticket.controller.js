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

export const getTicketByTrackingCodeHandler = asyncHandler(async (req, res) => {
  const ticket = await svc.getTicketByTrackingCode(req.params.tracking_code || req.params.trackingCode);
  return ok(res, ticket, 'ticket');
});

export const addMessageHandler = asyncHandler(async (req, res) => {
  const userId = req.user?.id || null;
  const senderType = userId ? 'User' : 'User';
  const msg = await svc.addMessageToTicket(req.params.id, req.body, senderType, userId);
  return created(res, msg, 'message added');
});
