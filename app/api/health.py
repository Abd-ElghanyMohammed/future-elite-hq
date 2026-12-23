from __future__ import annotations

from fastapi import APIRouter

from .. import __version__, db
from ..schemas import HealthOut

router = APIRouter(tags=["meta"])


@router.get("/health", response_model=HealthOut, summary="Liveness plus database check")
def health() -> HealthOut:
    database_ok = db.ping()
    return HealthOut(
        status="ok" if database_ok else "degraded",
        database="ok" if database_ok else "unreachable",
        version=__version__,
    )
