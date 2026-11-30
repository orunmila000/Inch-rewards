import json
import logging
from typing import List, Optional

from datetime import datetime, date

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from services.perf_metrics import Perf_metricsService

# Set up logging
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/entities/perf_metrics", tags=["perf_metrics"])


# ---------- Pydantic Schemas ----------
class Perf_metricsData(BaseModel):
    """Entity data schema (for create/update)"""
    account_id: int = None
    path: str = None
    metric: str
    value: float
    device: str = None


class Perf_metricsUpdateData(BaseModel):
    """Update entity data (partial updates allowed)"""
    account_id: Optional[int] = None
    path: Optional[str] = None
    metric: Optional[str] = None
    value: Optional[float] = None
    device: Optional[str] = None


class Perf_metricsResponse(BaseModel):
    """Entity response schema"""
    id: int
    account_id: Optional[int] = None
    path: Optional[str] = None
    metric: str
    value: float
    device: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class Perf_metricsListResponse(BaseModel):
    """List response schema"""
    items: List[Perf_metricsResponse]
    total: int
    skip: int
    limit: int


class Perf_metricsBatchCreateRequest(BaseModel):
    """Batch create request"""
    items: List[Perf_metricsData]


class Perf_metricsBatchUpdateItem(BaseModel):
    """Batch update item"""
    id: int
    updates: Perf_metricsUpdateData


class Perf_metricsBatchUpdateRequest(BaseModel):
    """Batch update request"""
    items: List[Perf_metricsBatchUpdateItem]


class Perf_metricsBatchDeleteRequest(BaseModel):
    """Batch delete request"""
    ids: List[int]


# ---------- Routes ----------
@router.get("", response_model=Perf_metricsListResponse)
async def query_perf_metricss(
    query: str = Query(None, description='Query conditions as JSON, e.g. {"id":2} or {"id":{"$gte":2}}'),
    sort: str = Query(None, description="Sort field (prefix with '-' for descending)"),
    skip: int = Query(0, ge=0, description="Number of records to skip"),
    limit: int = Query(20, ge=1, le=2000, description="Max number of records to return"),
    fields: str = Query(None, description="Comma-separated list of fields to return"),
    db: AsyncSession = Depends(get_db),
):
    """Query perf_metricss with filtering, sorting, and pagination"""
    logger.debug(f"Querying perf_metricss: query={query}, sort={sort}, skip={skip}, limit={limit}, fields={fields}")
    
    service = Perf_metricsService(db)
    try:
        # Parse query JSON if provided
        query_dict = None
        if query:
            try:
                query_dict = json.loads(query)
            except json.JSONDecodeError:
                raise HTTPException(status_code=400, detail="Invalid query JSON format")
        
        result = await service.get_list(
            skip=skip, 
            limit=limit,
            query_dict=query_dict,
            sort=sort,
        )
        logger.debug(f"Found {result['total']} perf_metricss")
        return result
    except HTTPException:
        raise
    except ValueError as e:
        logger.warning(f"Invalid perf_metrics query: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error querying perf_metricss: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.get("/all", response_model=Perf_metricsListResponse)
async def query_perf_metricss_all(
    query: str = Query(None, description='Query conditions as JSON, e.g. {"id":2} or {"id":{"$gte":2}}'),
    sort: str = Query(None, description="Sort field (prefix with '-' for descending)"),
    skip: int = Query(0, ge=0, description="Number of records to skip"),
    limit: int = Query(20, ge=1, le=2000, description="Max number of records to return"),
    fields: str = Query(None, description="Comma-separated list of fields to return"),
    db: AsyncSession = Depends(get_db),
):
    # Query perf_metricss with filtering, sorting, and pagination without user limitation
    logger.debug(f"Querying perf_metricss: query={query}, sort={sort}, skip={skip}, limit={limit}, fields={fields}")

    service = Perf_metricsService(db)
    try:
        # Parse query JSON if provided
        query_dict = None
        if query:
            try:
                query_dict = json.loads(query)
            except json.JSONDecodeError:
                raise HTTPException(status_code=400, detail="Invalid query JSON format")

        result = await service.get_list(
            skip=skip,
            limit=limit,
            query_dict=query_dict,
            sort=sort
        )
        logger.debug(f"Found {result['total']} perf_metricss")
        return result
    except HTTPException:
        raise
    except ValueError as e:
        logger.warning(f"Invalid perf_metrics query: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error querying perf_metricss: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.get("/{id}", response_model=Perf_metricsResponse)
async def get_perf_metrics(
    id: int,
    fields: str = Query(None, description="Comma-separated list of fields to return"),
    db: AsyncSession = Depends(get_db),
):
    """Get a single perf_metrics by ID"""
    logger.debug(f"Fetching perf_metrics with id: {id}, fields={fields}")
    
    service = Perf_metricsService(db)
    try:
        result = await service.get_by_id(id)
        if not result:
            logger.warning(f"Perf_metrics with id {id} not found")
            raise HTTPException(status_code=404, detail="Perf_metrics not found")
        
        return result
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching perf_metrics {id}: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.post("", response_model=Perf_metricsResponse, status_code=201)
async def create_perf_metrics(
    data: Perf_metricsData,
    db: AsyncSession = Depends(get_db),
):
    """Create a new perf_metrics"""
    logger.debug(f"Creating new perf_metrics with data: {data}")
    
    service = Perf_metricsService(db)
    try:
        result = await service.create(data.model_dump())
        if not result:
            raise HTTPException(status_code=400, detail="Failed to create perf_metrics")
        
        logger.info(f"Perf_metrics created successfully with id: {result.id}")
        return result
    except ValueError as e:
        logger.error(f"Validation error creating perf_metrics: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error creating perf_metrics: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.post("/batch", response_model=List[Perf_metricsResponse], status_code=201)
async def create_perf_metricss_batch(
    request: Perf_metricsBatchCreateRequest,
    db: AsyncSession = Depends(get_db),
):
    """Create multiple perf_metricss in a single request"""
    logger.debug(f"Batch creating {len(request.items)} perf_metricss")
    
    service = Perf_metricsService(db)
    results = []
    
    try:
        for item_data in request.items:
            result = await service.create(item_data.model_dump())
            if result:
                results.append(result)
        
        logger.info(f"Batch created {len(results)} perf_metricss successfully")
        return results
    except Exception as e:
        await db.rollback()
        logger.error(f"Error in batch create: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Batch create failed: {str(e)}")


@router.put("/batch", response_model=List[Perf_metricsResponse])
async def update_perf_metricss_batch(
    request: Perf_metricsBatchUpdateRequest,
    db: AsyncSession = Depends(get_db),
):
    """Update multiple perf_metricss in a single request"""
    logger.debug(f"Batch updating {len(request.items)} perf_metricss")
    
    service = Perf_metricsService(db)
    results = []
    
    try:
        for item in request.items:
            # Only include non-None values for partial updates
            update_dict = {k: v for k, v in item.updates.model_dump().items() if v is not None}
            result = await service.update(item.id, update_dict)
            if result:
                results.append(result)
        
        logger.info(f"Batch updated {len(results)} perf_metricss successfully")
        return results
    except Exception as e:
        await db.rollback()
        logger.error(f"Error in batch update: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Batch update failed: {str(e)}")


@router.put("/{id}", response_model=Perf_metricsResponse)
async def update_perf_metrics(
    id: int,
    data: Perf_metricsUpdateData,
    db: AsyncSession = Depends(get_db),
):
    """Update an existing perf_metrics"""
    logger.debug(f"Updating perf_metrics {id} with data: {data}")

    service = Perf_metricsService(db)
    try:
        # Only include non-None values for partial updates
        update_dict = {k: v for k, v in data.model_dump().items() if v is not None}
        result = await service.update(id, update_dict)
        if not result:
            logger.warning(f"Perf_metrics with id {id} not found for update")
            raise HTTPException(status_code=404, detail="Perf_metrics not found")
        
        logger.info(f"Perf_metrics {id} updated successfully")
        return result
    except HTTPException:
        raise
    except ValueError as e:
        logger.error(f"Validation error updating perf_metrics {id}: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error updating perf_metrics {id}: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.delete("/batch")
async def delete_perf_metricss_batch(
    request: Perf_metricsBatchDeleteRequest,
    db: AsyncSession = Depends(get_db),
):
    """Delete multiple perf_metricss by their IDs"""
    logger.debug(f"Batch deleting {len(request.ids)} perf_metricss")
    
    service = Perf_metricsService(db)
    deleted_count = 0
    
    try:
        for item_id in request.ids:
            success = await service.delete(item_id)
            if success:
                deleted_count += 1
        
        logger.info(f"Batch deleted {deleted_count} perf_metricss successfully")
        return {"message": f"Successfully deleted {deleted_count} perf_metricss", "deleted_count": deleted_count}
    except Exception as e:
        await db.rollback()
        logger.error(f"Error in batch delete: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Batch delete failed: {str(e)}")


@router.delete("/{id}")
async def delete_perf_metrics(
    id: int,
    db: AsyncSession = Depends(get_db),
):
    """Delete a single perf_metrics by ID"""
    logger.debug(f"Deleting perf_metrics with id: {id}")
    
    service = Perf_metricsService(db)
    try:
        success = await service.delete(id)
        if not success:
            logger.warning(f"Perf_metrics with id {id} not found for deletion")
            raise HTTPException(status_code=404, detail="Perf_metrics not found")
        
        logger.info(f"Perf_metrics {id} deleted successfully")
        return {"message": "Perf_metrics deleted successfully", "id": id}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting perf_metrics {id}: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")