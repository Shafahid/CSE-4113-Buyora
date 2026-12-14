from typing import Literal

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.db.session import DbSession
from app.services.observability import queue_snapshot

router = APIRouter(prefix="/health", tags=["health"])


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"


class HealthStatusResponse(BaseModel):
    status: Literal["ok"] = "ok"
    database: Literal["ok"] = "ok"
    queues: dict[str, dict[str, int]]
    optional_ai_workers: dict[str, int]


@router.get("/live", response_model=HealthResponse)
def liveness() -> HealthResponse:
    return HealthResponse()


@router.get(
    "/ready",
    response_model=HealthResponse,
    responses={503: {"description": "Database unavailable"}},
)
def readiness(db: DbSession) -> HealthResponse:
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        # Never return connection details, SQL, or credentials to API callers.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable",
        ) from None
    return HealthResponse()


@router.get(
    "/status",
    response_model=HealthStatusResponse,
    responses={503: {"description": "Database unavailable"}},
)
def operational_status(db: DbSession) -> HealthStatusResponse:
    """Expose aggregate queue counts and fresh worker capabilities without IDs."""
    try:
        db.execute(text("SELECT 1"))
        snapshot = queue_snapshot(db)
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database unavailable",
        ) from None
    return HealthStatusResponse(**snapshot)
