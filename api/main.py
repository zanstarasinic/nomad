"""NOMAD REST API, and the built frontend when frontend/dist exists.  python -m api"""
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.gzip import GZipMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from api.deps import get_db  # noqa: F401  (tests override this dependency via api.main)
from api.routers import anomalies, budgets, export, goals, overview, review, rules, settings, simulator, subscriptions, system, transactions
from core import config, database, i18n, scheduler
from ingestion import enable_banking

ORIGINS = config.origins()


@asynccontextmanager
async def lifespan(_app):
    scheduler.start()          # does nothing when AUTO_SYNC_ENABLED is false
    yield
    scheduler.stop()


app = FastAPI(title="NOMAD", lifespan=lifespan)


@app.middleware("http")
async def block_foreign_writes(request: Request, call_next):
    # Any website could otherwise make the browser post to this local server.
    origin = request.headers.get("origin")
    if request.method not in ("GET", "HEAD", "OPTIONS") and origin and origin not in ORIGINS:
        return JSONResponse({"detail": "origin not allowed"}, 403)
    return await call_next(request)


@app.middleware("http")
async def language(request: Request, call_next):
    # Text the server writes (explanations, summaries) follows the app's language: the page says which one it shows,
    # anything else (curl, an old page) gets the saved setting.
    # Downloads opened by a link can't send headers, so `?lang=` counts too (and wins).
    wanted = request.query_params.get("lang") if request.query_params.get("lang") in i18n.LANGS else request.headers.get("x-nomad-lang")
    if wanted not in i18n.LANGS and request.url.path.startswith("/api/"):
        conn = database.connect()
        try:
            wanted = scheduler.get_text(conn, "language", "sl")
        finally:
            conn.close()
    i18n.set_lang(wanted)
    return await call_next(request)


app.add_middleware(CORSMiddleware, allow_origins=sorted(ORIGINS), allow_methods=["*"], allow_headers=["*"])
# Rejects requests addressed to any other host name (DNS rebinding); a server adds its Tailscale IP via BIND_HOST/ALLOWED_HOSTS.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=[*config.hosts(), "testserver"])
app.add_middleware(GZipMiddleware, minimum_size=1024)   # the JS bundle and transaction lists shrink ~4x; matters over Tailscale


@app.exception_handler(ValueError)
async def bad_value(_, e):
    return JSONResponse({"detail": str(e)}, 400)


@app.exception_handler(enable_banking.EnableBankingError)
async def bank_error(_, e):
    return JSONResponse({"detail": str(e)}, 502)


for module in (overview, transactions, subscriptions, budgets, goals, review, export, rules, anomalies, simulator, settings, system):
    app.include_router(module.router)


# Registered after the routers, or it would shadow real routes.
@app.api_route("/api/{rest:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
def api_not_found(rest: str):
    raise HTTPException(404, "not found")


# --- built frontend (production mode): one process serves the API and the app ------------

class ImmutableAssets(StaticFiles):
    """Vite puts a content hash in every asset name, so the browser can keep them forever and never ask again."""
    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


if (config.DIST / "assets").is_dir():
    app.mount("/assets", ImmutableAssets(directory=config.DIST / "assets"), name="assets")


@app.get("/{full_path:path}", include_in_schema=False)
def spa(full_path: str):
    index = config.DIST / "index.html"
    if not index.exists():
        raise HTTPException(404, "frontend is not built: cd frontend && npm run build")
    file = (config.DIST / full_path).resolve()
    if full_path and file.is_file() and file.is_relative_to(config.DIST.resolve()):
        # fonts and icons keep their names between versions: cache a week, then revalidate
        return FileResponse(file, headers={"Cache-Control": "public, max-age=604800"})
    # every other path is a page of the app; no-cache so a home-screen app picks up new versions
    return FileResponse(index, headers={"Cache-Control": "no-cache"})
