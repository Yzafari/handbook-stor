import { Router } from 'express';
import { optionalAuthenticate } from '../../middlewares/auth.middleware.js';
import * as controller from './market.controller.js';
import storesRouter from './market.stores.routes.js';
import cartRouter from './market.cart.routes.js';
import ordersRouter from './market.orders.routes.js';
import settingsRouter from './market.settings.routes.js';
import taxRouter from './market.tax.routes.js';
import paymentRouter from './market.payment.routes.js';
import sellerOrdersRouter from './market.seller-orders.routes.js';
import sellerProductsRouter from './market.seller-products.routes.js';
import categoriesRouter from './market.categories.routes.js';
import companySettingsRouter from './market.company-settings.routes.js';
import adminInventoryRouter from './market.admin-inventory.routes.js';
import adminProductsRouter from './market.admin-products.routes.js';
import adminCatalogRouter from './market.admin-catalog.routes.js';
import sellersRouter from './market.sellers.routes.js';
import settlementsRouter from './market.settlements.routes.js';
import opportunitiesRouter from './market.opportunities.routes.js';
import priceRequestRouter from './market.price-request.routes.js';
import reportsRouter from './market.reports.routes.js';

const router = Router();

router.use(optionalAuthenticate);

router.get('/categories', controller.categories);
router.get('/featured', controller.featuredProducts);
router.get('/products/featured', controller.featuredProducts);
router.get('/products', controller.products);
router.get('/products/:id', controller.productDetail);
router.get('/products/:id/listings', controller.productListings);
router.get('/products/:id/price-history', controller.productPriceHistory);
router.get('/stores', controller.stores);
router.get('/stores/slug/:slug', controller.storeBySlug);
router.get('/stores/:id', controller.storeDetail);
router.get('/search', controller.search);

router.use('/', storesRouter);
router.use('/', cartRouter);
// Must come before ordersRouter: GET /orders/:id (authenticated) would otherwise match the Zarinpal redirect /orders/verify-payment.
router.use('/', paymentRouter);
router.use('/', ordersRouter);
router.use('/', settingsRouter);
router.use('/', taxRouter);
router.use('/', sellerProductsRouter);
router.use('/', sellerOrdersRouter);
router.use('/', opportunitiesRouter);
router.use('/', priceRequestRouter);
router.use('/', reportsRouter);
// Kept last: its router-level authenticate/authorizeRoles runs for every request entering it and would block routes mounted after it.
router.use('/', adminCatalogRouter);
router.use('/', adminProductsRouter);
router.use('/', settlementsRouter);
router.use('/', categoriesRouter);
router.use('/', companySettingsRouter);
router.use('/', adminInventoryRouter);
router.use('/', sellersRouter);

export default router;
