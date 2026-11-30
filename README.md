# 1inch Rewards

A standalone rewards portal with a React + Vite frontend, a FastAPI application backend, and PostgreSQL as the system of record.

## Architecture

- **Frontend:** React, TypeScript, Vite and the app's own HTTP client.
- **Backend:** FastAPI routes and application services maintained in this repository.
- **Persistence:** PostgreSQL through SQLAlchemy/asyncpg.
- **Hosting:** Render static site (frontend), web service (backend), and PostgreSQL database.

The frontend calls the 1inch Rewards backend configured with `VITE_API_BASE_URL`. This is an internal first-party API owned by this project, not a dependency on a hosted app-builder API bridge. Core account, session, balance, transaction, payout-method, support-chat and notification records are handled by the project's backend and database.

## Local development

### Backend

```bash
cd app/backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
export DATABASE_URL="postgresql+asyncpg://USER:PASSWORD@HOST:5432/DB"
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

Health check: `GET http://127.0.0.1:8000/health`.

### Frontend

```bash
cd app/frontend
pnpm install
VITE_API_BASE_URL=http://127.0.0.1:8000 pnpm run dev
```

Production builds use `pnpm run build`.

## Render deployment

The root `render.yaml` defines the frontend, backend and PostgreSQL resources. Configure secrets and any required service settings in Render's Environment dashboard; do not commit credentials to this repository.

## Production data policy

Production startup creates/initializes the application's database schema and admin bootstrap flow. It does **not** load the generated JSON mock-data fixtures. Real catalogue, payout, account and transaction records must be created through authorized application workflows or explicitly imported from verified business records. Never use mock balances, invented products, or fabricated supplier prices as live data.

## Security and operations

- Keep database credentials, signing secrets, VAPID private keys and payment credentials in environment variables.
- Use HTTPS for deployed frontend/backend traffic.
- Restrict CORS to the deployed frontend origin before public production use.
- Back up PostgreSQL and test restoration before schema/data migrations.
- Run automated tests and verify registration, login, session refresh, user flows and admin authorization against the deployed backend before declaring a release production-ready.

## Preserved source archive

The original `1inch Reward.zip` archive at the repository root is retained as supplied. The extracted source under `app/` is the deployable application.
