# Mages — WAIO Learning Portal

Standalone learning portal and FastAPI backend for the West African Informatics Olympiad (`mages.wafricanio.org`), decoupled from the public `wafricanio.org` website.

## Deployment (Vercel)
Import `WAIOl-OGR/mages` into Vercel and configure the environment variables in [deploy/VERCEL_SPLIT.md](deploy/VERCEL_SPLIT.md).

## Local Development & Tests
```bash
pip install -r requirements-dev.txt
pytest api/tests
python api/scripts/demo_server.py
cd web && npm install && npm test && npm run typecheck && npm run build
```
