import prisma from '../config/database.js';
import { AppError } from '../utils/response.util.js';
import { logEvent } from './audit.service.js';

function genTrackingCode() {
  const year = new Date().getFullYear();
  const seq = Math.floor(Math.random() * 900000) + 100000;
  return `TKT-${year}-${seq}`;
}

export async function createTicket(body = {}, userId = null) {
  const subject = String(body.subject || '').trim();
  const message = String(body.message || '').trim();
  if (!subject || !message) throw new AppError(400, 'VALIDATION_ERROR', 'subject و message الزامی هستند');
  const category = body.category || 'Other';
  const guestIdentifier = body.guest_identifier || body.guestIdentifier || null;

  let trackingCode = genTrackingCode();
  // ensure unique
  for (let i = 0; i < 5; i++) {
    const exists = await prisma.supportTicket.findUnique({ where: { trackingCode } });
    if (!exists) break;
    trackingCode = genTrackingCode();
  }

  const ticket = await prisma.supportTicket.create({
    data: {
      userId: userId || null,
      guestIdentifier: userId ? null : (guestIdentifier || null),
      subject,
      message,
      category,
      status: 'OPEN',
      priority: 'Normal',
      trackingCode,
    },
  });

  // create first message
  await prisma.supportTicketMessage.create({
    data: {
      ticketId: ticket.id,
      senderType: 'User',
      senderId: userId || null,
      message,
    },
  });

  await logEvent({ userId, action: 'TICKET_CREATED', entity: 'SupportTicket', entityId: ticket.id });
  return { ticket_id: ticket.id, tracking_code: trackingCode };
}

export async function listMyTickets(userId) {
  if (!userId) return [];
  return prisma.supportTicket.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: { messages: { orderBy: { createdAt: 'asc' } } },
  });
}

export async function getTicketByTrackingCode(code) {
  const ticket = await prisma.supportTicket.findUnique({
    where: { trackingCode: code },
    include: { messages: { orderBy: { createdAt: 'asc' } } },
  });
  if (!ticket) throw new AppError(404, 'NOT_FOUND', 'تیکت یافت نشد');
  return ticket;
}

export async function addMessageToTicket(ticketId, body, senderType, senderId) {
  const message = String(body.message || body.body || '').trim();
  if (!message) throw new AppError(400, 'VALIDATION_ERROR', 'message الزامی است');
  const ticket = await prisma.supportTicket.findUnique({ where: { id: ticketId } });
  if (!ticket) throw new AppError(404, 'NOT_FOUND', 'تیکت یافت نشد');
  if (String(ticket.status).toUpperCase() === 'CLOSED') {
    throw new AppError(400, 'TICKET_CLOSED', 'تیکت بسته شده است');
  }
  const msg = await prisma.supportTicketMessage.create({
    data: {
      ticketId,
      senderType,
      senderId: senderId || null,
      message,
      attachments: body.attachments || null,
    },
  });
  await prisma.supportTicket.update({ where: { id: ticketId }, data: { updatedAt: new Date() } });
  return msg;
}
