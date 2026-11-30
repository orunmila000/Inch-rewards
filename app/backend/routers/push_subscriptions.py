import json
import logging
from typing import List, Optional

from datetime import datetime, date

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from services.push_subscriptions import Push_subscriptionsService

# Set up logging
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/entities/push_subscriptions", tags=["push_subscriptions"])


# ---------- Pydantic Schemas ----------
class Push_subscriptionsData(BaseModel):
    """Entity data schema (for create/update)"""
    account_id: int = None
    role: str = None
    endpoint: str
    p256dh: str = None
    auth_secret: str = None
    user_agent: str = None


class Push_subscriptionsUpdateData(BaseModel):
    """Update entity data (partial updates allowed)"""
    account_id: Optional[int] = None
    role: Optional[str] = None
    endpoint: Optional[str] = None
    p256dh: Optional[str] = None
    auth_secret: Optional[str] = None
    user_agent: Optional[str] = None


class Push_subscriptionsResponse(BaseModel):
    """Entity response schema"""
    id: int
    account_id: Optional[int] = None
    role: Optional[str] = None
    endpoint: str
    p256dh: Optional[str] = None
    auth_secret: Optional[str] = None
    user_agent: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class Push_subscriptionsListResponse(BaseModel):
    """List response schema"""
    items: List[Push_subscriptionsResponse]
    total: int
    skip: int
    limit: int


class Push_subscriptionsBatchCreateRequest(BaseModel):
    """Batch create request"""
    items: List[Push_subscriptionsData]


class Push_subscriptionsBatchUpdateItem(BaseModel):
    """Batch update item"""
    id: int
    updates: Push_subscriptionsUpdateData


class Push_subscriptionsBatchUpdateRequest(BaseModel):
    """Batch update request"""
    items: List[Push_subscriptionsBatchUpdateItem]


class Push_subscriptionsBatchDeleteRequest(BaseModel):
    """Batch delete request"""
    ids: List[int]


# ---------- Routes ----------
@router.get("", response_model=Push_subscriptionsListResponse)
async def query_push_subscriptionss(
    query: str = Query(None, description='Query conditions as JSON, e.g. {"id":2} or {"id":{"$gte":2}}'),
    sort: str = Query(None, description="Sort field (prefix with '-' for descending)"),
    skip: int = Query(0, ge=0, description="Number of records to skip"),
    limit: int = Query(20, ge=1, le=2000, description="Max number of records to return"),
    fields: str = Query(None, description="Comma-separated list of fields to return"),
    db: AsyncSession = Depends(get_db),
):
    """Query push_subscriptionss with filtering, sorting, and pagination"""
    logger.debug(f"Querying push_subscriptionss: query={query}, sort={sort}, skip={skip}, limit={limit}, fields={fields}")
    
    service = Push_subscriptionsService(db)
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
        logger.debug(f"Found {result['total']} push_subscriptionss")
        return result
    except HTTPException:
        raise
    except ValueError as e:
        logger.warning(f"Invalid push_subscriptions query: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error querying push_subscriptionss: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.get("/all", response_model=Push_subscriptionsListResponse)
async def query_push_subscriptionss_all(
    query: str = Query(None, description='Query conditions as JSON, e.g. {"id":2} or {"id":{"$gte":2}}'),
    sort: str = Query(None, description="Sort field (prefix with '-' for descending)"),
    skip: int = Query(0, ge=0, description="Number of records to skip"),
    limit: int = Query(20, ge=1, le=2000, description="Max number of records to return"),
    fields: str = Query(None, description="Comma-separated list of fields to return"),
    db: AsyncSession = Depends(get_db),
):
    # Query push_subscriptionss with filtering, sorting, and pagination without user limitation
    logger.debug(f"Querying push_subscriptionss: query={query}, sort={sort}, skip={skip}, limit={limit}, fields={fields}")

    service = Push_subscriptionsService(db)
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
        logger.debug(f"Found {result['total']} push_subscriptionss")
        return result
    except HTTPException:
        raise
    except ValueError as e:
        logger.warning(f"Invalid push_subscriptions query: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error querying push_subscriptionss: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.get("/{id}", response_model=Push_subscriptionsResponse)
async def get_push_subscriptions(
    id: int,
    fields: str = Query(None, description="Comma-separated list of fields to return"),
    db: AsyncSession = Depends(get_db),
):
    """Get a single push_subscriptions by ID"""
    logger.debug(f"Fetching push_subscriptions with id: {id}, fields={fields}")
    
    service = Push_subscriptionsService(db)
    try:
        result = await service.get_by_id(id)
        if not result:
            logger.warning(f"Push_subscriptions with id {id} not found")
            raise HTTPException(status_code=404, detail="Push_subscriptions not found")
        
        return result
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching push_subscriptions {id}: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.post("", response_model=Push_subscriptionsResponse, status_code=201)
async def create_push_subscriptions(
    data: Push_subscriptionsData,
    db: AsyncSession = Depends(get_db),
):
    """Create a new push_subscriptions"""
    logger.debug(f"Creating new push_subscriptions with data: {data}")
    
    service = Push_subscriptionsService(db)
    try:
        result = await service.create(data.model_dump())
        if not result:
            raise HTTPException(status_code=400, detail="Failed to create push_subscriptions")
        
        logger.info(f"Push_subscriptions created successfully with id: {result.id}")
        return result
    except ValueError as e:
        logger.error(f"Validation error creating push_subscriptions: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error creating push_subscriptions: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.post("/batch", response_model=List[Push_subscriptionsResponse], status_code=201)
async def create_push_subscriptionss_batch(
    request: Push_subscriptionsBatchCreateRequest,
    db: AsyncSession = Depends(get_db),
):
    """Create multiple push_subscriptionss in a single request"""
    logger.debug(f"Batch creating {len(request.items)} push_subscriptionss")
    
    service = Push_subscriptionsService(db)
    results = []
    
    try:
        for item_data in request.items:
            result = await service.create(item_data.model_dump())
            if result:
                results.append(result)
        
        logger.info(f"Batch created {len(results)} push_subscriptionss successfully")
        return results
    except Exception as e:
        await db.rollback()
        logger.error(f"Error in batch create: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Batch create failed: {str(e)}")


@router.put("/batch", response_model=List[Push_subscriptionsResponse])
async def update_push_subscriptionss_batch(
    request: Push_subscriptionsBatchUpdateRequest,
    db: AsyncSession = Depends(get_db),
):
    """Update multiple push_subscriptionss in a single request"""
    logger.debug(f"Batch updating {len(request.items)} push_subscriptionss")
    
    service = Push_subscriptionsService(db)
    results = []
    
    try:
        for item in request.items:
            # Only include non-None values for partial updates
            update_dict = {k: v for k, v in item.updates.model_dump().items() if v is not None}
            result = await service.update(item.id, update_dict)
            if result:
                results.append(result)
        
        logger.info(f"Batch updated {len(results)} push_subscriptionss successfully")
        return results
    except Exception as e:
        await db.rollback()
        logger.error(f"Error in batch update: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Batch update failed: {str(e)}")


@router.put("/{id}", response_model=Push_subscriptionsResponse)
async def update_push_subscriptions(
    id: int,
    data: Push_subscriptionsUpdateData,
    db: AsyncSession = Depends(get_db),
):
    """Update an existing push_subscriptions"""
    logger.debug(f"Updating push_subscriptions {id} with data: {data}")

    service = Push_subscriptionsService(db)
    try:
        # Only include non-None values for partial updates
        update_dict = {k: v for k, v in data.model_dump().items() if v is not None}
        result = await service.update(id, update_dict)
        if not result:
            logger.warning(f"Push_subscriptions with id {id} not found for update")
            raise HTTPException(status_code=404, detail="Push_subscriptions not found")
        
        logger.info(f"Push_subscriptions {id} updated successfully")
        return result
    except HTTPException:
        raise
    except ValueError as e:
        logger.error(f"Validation error updating push_subscriptions {id}: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error updating push_subscriptions {id}: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.delete("/batch")
async def delete_push_subscriptionss_batch(
    request: Push_subscriptionsBatchDeleteRequest,
    db: AsyncSession = Depends(get_db),
):
    """Delete multiple push_subscriptionss by their IDs"""
    logger.debug(f"Batch deleting {len(request.ids)} push_subscriptionss")
    
    service = Push_subscriptionsService(db)
    deleted_count = 0
    
    try:
        for item_id in request.ids:
            success = await service.delete(item_id)
            if success:
                deleted_count += 1
        
        logger.info(f"Batch deleted {deleted_count} push_subscriptionss successfully")
        return {"message": f"Successfully deleted {deleted_count} push_subscriptionss", "deleted_count": deleted_count}
    except Exception as e:
        await db.rollback()
        logger.error(f"Error in batch delete: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Batch delete failed: {str(e)}")


@router.delete("/{id}")
async def delete_push_subscriptions(
    id: int,
    db: AsyncSession = Depends(get_db),
):
    """Delete a single push_subscriptions by ID"""
    logger.debug(f"Deleting push_subscriptions with id: {id}")
    
    service = Push_subscriptionsService(db)
    try:
        success = await service.delete(id)
        if not success:
            logger.warning(f"Push_subscriptions with id {id} not found for deletion")
            raise HTTPException(status_code=404, detail="Push_subscriptions not found")
        
        logger.info(f"Push_subscriptions {id} deleted successfully")
        return {"message": "Push_subscriptions deleted successfully", "id": id}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting push_subscriptions {id}: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")