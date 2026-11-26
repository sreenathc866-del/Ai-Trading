from fastapi import APIRouter
from app.schemas.learning import AIHistoricalLearningReport
from app.services.learning.performance_engine import performance_engine

router = APIRouter()

@router.get("/insights", response_model=AIHistoricalLearningReport)
async def get_performance_learning_insights():
    """
    Returns AI performance learning diagnostics, strategy tiering,
    and adaptive recommendations based on historical trade outcomes.
    """
    return performance_engine.analyze_performance()
