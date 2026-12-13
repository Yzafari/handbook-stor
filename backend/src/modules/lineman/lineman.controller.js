import asyncHandler from '../../utils/asyncHandler.util.js';
import { ok } from '../../utils/response.util.js';
import * as service from './lineman.service.js';

export const getProfile = asyncHandler(async (req, res) => ok(res, { profile: await service.getProfile(req.user.id) }));

export const saveProfile = asyncHandler(async (req, res) => ok(res, { profile: await service.saveProfile(req.user.id, req.body?.data) }, 'پیشرفت بازی ذخیره شد'));
