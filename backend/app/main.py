import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.core.websocket import ws_manager
from app.api.v1 import user, market, technical, signals, risk, trades, backtest, live_broker, modes, learning, fno

logging.basicConfig(
    level=logging.INFO if settings.DEBUG else logging.WARNING,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)
logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    import asyncio
    logger.info(f"Starting {settings.PROJECT_NAME} v{settings.VERSION} [{settings.ENVIRONMENT}]")
    
    # Auto-initialize Angel One session on startup if credentials exist in Environment
    api_key = settings.get_angel_api_key()
    client_code = settings.get_angel_client_code()
    if api_key and client_code:
        try:
            from app.services.broker.angel_live import angel_live_broker
            angel_live_broker.api_key = api_key
            angel_live_broker.client_code = client_code
            angel_live_broker.password = settings.get_angel_password()
            angel_live_broker.totp_secret = settings.get_angel_totp_secret()
            success, msg = angel_live_broker.connect()
            logger.info(f"Startup Angel One session initialization: {msg}")
        except Exception as e:
            logger.warning(f"Startup Angel One session check: {e}")

    async def _background_position_monitor():
        from app.services.broker.fno_engine import fno_engine
        from app.services.broker.angel_live import angel_live_broker
        tick = 0
        while True:
            try:
                await asyncio.sleep(2)
                tick += 1
                if fno_engine.positions:
                    await asyncio.to_thread(fno_engine.monitor_positions)
                if tick % 2 == 0 and angel_live_broker.is_connected():
                    await asyncio.to_thread(angel_live_broker.monitor_and_manage_live_positions)
            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.debug(f"Background monitor tick error: {exc}")

    monitor_task = asyncio.create_task(_background_position_monitor())
    yield
    monitor_task.cancel()
    logger.info("Shutting down trading backend services...")

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc"
)

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include Routers
app.include_router(user.router, prefix=f"{settings.API_V1_STR}/users", tags=["Users & Auth"])
app.include_router(market.router, prefix=f"{settings.API_V1_STR}/market", tags=["Market Data"])
app.include_router(technical.router, prefix=f"{settings.API_V1_STR}/technical", tags=["Technical Analysis"])
app.include_router(signals.router, prefix=f"{settings.API_V1_STR}/signals", tags=["AI Signals & Evaluation"])
app.include_router(risk.router, prefix=f"{settings.API_V1_STR}/risk", tags=["Risk Management Engine"])
app.include_router(trades.router, prefix=f"{settings.API_V1_STR}/trades", tags=["Paper & Live Trades"])
app.include_router(backtest.router, prefix=f"{settings.API_V1_STR}/backtest", tags=["Backtesting Engine"])
app.include_router(live_broker.router, prefix=f"{settings.API_V1_STR}/broker", tags=["Angel One Live Broker"])
app.include_router(modes.router, prefix=f"{settings.API_V1_STR}/modes", tags=["Trading Modes & Approvals"])
app.include_router(learning.router, prefix=f"{settings.API_V1_STR}/learning", tags=["AI Performance Learning"])
app.include_router(fno.router, prefix=f"{settings.API_V1_STR}/fno", tags=["F&O Options & Spreads"])

@app.get("/health", tags=["Health"])
async def health_check():
    return {
        "status": "healthy",
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "environment": settings.ENVIRONMENT
    }

@app.websocket("/ws/market")
async def market_websocket_endpoint(websocket: WebSocket):
    await ws_manager.connect(websocket, user_id="public")
    try:
        while True:
            # Echo or receive subscriptions
            data = await websocket.receive_text()
            await websocket.send_json({"type": "ACK", "payload": data})
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket, user_id="public")

# Mount React production build for All-in-One single service deployment
from pathlib import Path
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

frontend_dist = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
if frontend_dist.exists() and (frontend_dist / "index.html").exists():
    # Mount assets directory
    assets_dir = frontend_dist / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    # Serve index.html for root and any SPA client route
    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        file_path = frontend_dist / full_path
        if file_path.exists() and file_path.is_file():
            return FileResponse(file_path)
        return FileResponse(frontend_dist / "index.html")
