# Deployment Checklist

## Environment variables
- DATABASE_URL
- JWT_SECRET
- PORT
- NODE_ENV
- ENABLE_SANDBOX_PAYMENT=false in production
- API_BASE_URL

## Deploy commands
- npm install
- npx prisma migrate deploy
- npx prisma db seed
- npm run build (frontend)

## Storage
- Persist `backend/uploads/products`.
- Serve `/uploads`.

## Cron
- Keep process manager running cron every 10 minutes.
- Excel output: `backend/uploads/market-sellers.xlsx`.

## Security
- Create SUPER_ADMIN securely.
- Keep mock-pay disabled in production.
- Never commit `.env`.