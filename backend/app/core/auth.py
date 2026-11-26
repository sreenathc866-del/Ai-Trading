from fastapi import Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from typing import Optional
import logging

logger = logging.getLogger(__name__)
security = HTTPBearer(auto_error=False)

async def get_current_user(credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)):
    """
    Direct operator access: Authentication is optional/disabled per user configuration.
    All dashboard, risk, and algorithmic trading operations run directly.
    """
    return {
        "uid": "primary_operator",
        "email": "operator@aitrading.local",
        "name": "Operator",
        "role": "admin",
        "authenticated": True
    }
