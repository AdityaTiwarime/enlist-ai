import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response, status

from app.api.deps import get_database, get_rate_limiter
from app.core.rate_limit import RateLimiter
from app.db.session import Database

router = APIRouter(prefix="/health", tags=["health"])


@router.get("/live")
async def live() -> dict[str, str]:
    """The process is up."""
    return {"status": "ok"}


@router.get("/ready")
async def ready(
    request: Request,
    response: Response,
    db: Annotated[Database, Depends(get_database)],
    limiter: Annotated[RateLimiter, Depends(get_rate_limiter)],
) -> dict[str, object]:
    """Dependencies answer. 503 if the database is down (Redis is optional: limits fail open)."""
    checks: dict[str, str] = {}
    try:
        await db.ping()
        checks["database"] = "ok"
    except Exception:  # noqa: BLE001 - report, don't crash the probe
        checks["database"] = "unavailable"
    if limiter.enabled:
        try:
            await asyncio.wait_for(limiter.ping(), 1)
            checks["redis"] = "ok"
        except Exception:  # noqa: BLE001
            checks["redis"] = "unavailable"
    healthy = checks["database"] == "ok"
    if not healthy:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {"status": "ok" if healthy else "degraded", "checks": checks}
