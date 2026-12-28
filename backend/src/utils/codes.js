import { randomUUID } from 'node:crypto';

export function buildOrderCode(jalaliYear, seq) {
  const padded = String(seq).padStart(6, '0');
  return `ORD-${jalaliYear}-${padded}`;
}

export function buildInvoiceCode(jalaliYear, seq) {
  const padded = String(seq).padStart(6, '0');
  return `INV-${jalaliYear}-${padded}`;
}

export function buildSystemUid(orderCode) {
  return `${orderCode}-${Date.now()}-${randomUUID().slice(0, 8)}`;
}