import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validation.middleware.js';
import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok, created } from '../../utils/response.util.js';
import {
  listCarts,
  createCart,
  getDefaultCartDetail,
  getCartDetail,
  renameCart,
  deleteCart,
  addCartItem,
  updateCartItem,
  removeCartItem,
} from './market.cart.service.js';

const router = Router();

const idString = z.string().trim().min(1).max(128);

const cartIdParams = z.object({
  id: idString,
});

const cartItemParams = z.object({
  id: idString,
  itemId: idString,
});

const cartNameBody = z.object({
  name: z.string().trim().min(1).max(60),
});

const addItemBody = z.object({
  listingId: idString,
  quantity: z.number().int().min(1).max(1000000),
});

const updateItemBody = z.object({
  quantity: z.number().int().min(1).max(1000000),
});

router.get(
  '/carts',
  authenticate,
  asyncHandler(async (req, res) => {
    const carts = await listCarts(req.user.id);
    return ok(res, carts);
  }),
);

router.post(
  '/carts',
  authenticate,
  validate({ body: cartNameBody }),
  asyncHandler(async (req, res) => {
    const cart = await createCart(req.user.id, req.body.name);
    return created(res, cart);
  }),
);

router.get(
  '/carts/default',
  authenticate,
  asyncHandler(async (req, res) => {
    const cart = await getDefaultCartDetail(req.user.id);
    return ok(res, cart);
  }),
);

router.get(
  '/carts/:id',
  authenticate,
  validate({ params: cartIdParams }),
  asyncHandler(async (req, res) => {
    const cart = await getCartDetail(req.user.id, req.params.id);
    return ok(res, cart);
  }),
);

router.put(
  '/carts/:id',
  authenticate,
  validate({ params: cartIdParams, body: cartNameBody }),
  asyncHandler(async (req, res) => {
    const cart = await renameCart(req.user.id, req.params.id, req.body.name);
    return ok(res, cart);
  }),
);

router.delete(
  '/carts/:id',
  authenticate,
  validate({ params: cartIdParams }),
  asyncHandler(async (req, res) => {
    const result = await deleteCart(req.user.id, req.params.id);
    return ok(res, result);
  }),
);

router.post(
  '/carts/:id/items',
  authenticate,
  validate({ params: cartIdParams, body: addItemBody }),
  asyncHandler(async (req, res) => {
    const cart = await addCartItem(req.user.id, req.params.id, req.body);
    return created(res, cart);
  }),
);

router.put(
  '/carts/:id/items/:itemId',
  authenticate,
  validate({ params: cartItemParams, body: updateItemBody }),
  asyncHandler(async (req, res) => {
    const cart = await updateCartItem(req.user.id, req.params.id, req.params.itemId, req.body.quantity);
    return ok(res, cart);
  }),
);

router.delete(
  '/carts/:id/items/:itemId',
  authenticate,
  validate({ params: cartItemParams }),
  asyncHandler(async (req, res) => {
    const cart = await removeCartItem(req.user.id, req.params.id, req.params.itemId);
    return ok(res, cart);
  }),
);

export default router;
