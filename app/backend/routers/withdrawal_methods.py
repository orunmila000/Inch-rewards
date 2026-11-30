import json
import logging
from typing import List, Optional

from datetime import datetime, date

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from services.withdrawal_methods import Withdrawal_methodsService

# Set up logging
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/entities/withdrawal_methods", tags=["withdrawal_methods"])


# ---------- Pydantic Schemas ----------
class Withdrawal_methodsData(BaseModel):
    """Entity data schema (for create/update)"""
    name: str
    kind: str
    field_label: str = None
    field_hint: str = None
    address_label: str = None
    address_value: str = None
    instructions: str = None
    icon_key: str = None
    deposit_enabled: bool = None
    withdraw_enabled: bool = None
    enabled: bool = None
    sort_order: int = None


class Withdrawal_methodsUpdateData(BaseModel):
    """Update entity data (partial updates allowed)"""
    name: Optional[str] = None
    kind: Optional[str] = None
    field_label: Optional[str] = None
    field_hint: Optional[str] = None
    address_label: Optional[str] = None
    address_value: Optional[str] = None
    instructions: Optional[str] = None
    icon_key: Optional[str] = None
    deposit_enabled: Optional[bool] = None
    withdraw_enabled: Optional[bool] = None
    enabled: Optional[bool] = None
    sort_order: Optional[int] = None


class Withdrawal_methodsResponse(BaseModel):
    """Entity response schema"""
    id: int
    name: str
    kind: str
    field_label: Optional[str] = None
    field_hint: Optional[str] = None
    address_label: Optional[str] = None
    address_value: Optional[str] = None
    instructions: Optional[str] = None
    icon_key: Optional[str] = None
    deposit_enabled: Optional[bool] = None
    withdraw_enabled: Optional[bool] = None
    enabled: Optional[bool] = None
    sort_order: Optional[int] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class Withdrawal_methodsListResponse(BaseModel):
    """List response schema"""
    items: List[Withdrawal_methodsResponse]
    total: int
    skip: int
    limit: int


class Withdrawal_methodsBatchCreateRequest(BaseModel):
    """Batch create request"""
    items: List[Withdrawal_methodsData]


class Withdrawal_methodsBatchUpdateItem(BaseModel):
    """Batch update item"""
    id: int
    updates: Withdrawal_methodsUpdateData


class Withdrawal_methodsBatchUpdateRequest(BaseModel):
    """Batch update request"""
    items: List[Withdrawal_methodsBatchUpdateItem]


class Withdrawal_methodsBatchDeleteRequest(BaseModel):
    """Batch delete request"""
    ids: List[int]


# ---------- Routes ----------
@router.get("", response_model=Withdrawal_methodsListResponse)
async def query_withdrawal_methodss(
    query: str = Query(None, description='Query conditions as JSON, e.g. {"id":2} or {"id":{"$gte":2}}'),
    sort: str = Query(None, description="Sort field (prefix with '-' for descending)"),
    skip: int = Query(0, ge=0, description="Number of records to skip"),
    limit: int = Query(20, ge=1, le=2000, description="Max number of records to return"),
    fields: str = Query(None, description="Comma-separated list of fields to return"),
    db: AsyncSession = Depends(get_db),
):
    """Query withdrawal_methodss with filtering, sorting, and pagination"""
    logger.debug(f"Querying withdrawal_methodss: query={query}, sort={sort}, skip={skip}, limit={limit}, fields={fields}")
    
    service = Withdrawal_methodsService(db)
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
        logger.debug(f"Found {result['total']} withdrawal_methodss")
        return result
    except HTTPException:
        raise
    except ValueError as e:
        logger.warning(f"Invalid withdrawal_methods query: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error querying withdrawal_methodss: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.get("/all", response_model=Withdrawal_methodsListResponse)
async def query_withdrawal_methodss_all(
    query: str = Query(None, description='Query conditions as JSON, e.g. {"id":2} or {"id":{"$gte":2}}'),
    sort: str = Query(None, description="Sort field (prefix with '-' for descending)"),
    skip: int = Query(0, ge=0, description="Number of records to skip"),
    limit: int = Query(20, ge=1, le=2000, description="Max number of records to return"),
    fields: str = Query(None, description="Comma-separated list of fields to return"),
    db: AsyncSession = Depends(get_db),
):
    # Query withdrawal_methodss with filtering, sorting, and pagination without user limitation
    logger.debug(f"Querying withdrawal_methodss: query={query}, sort={sort}, skip={skip}, limit={limit}, fields={fields}")

    service = Withdrawal_methodsService(db)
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
        logger.debug(f"Found {result['total']} withdrawal_methodss")
        return result
    except HTTPException:
        raise
    except ValueError as e:
        logger.warning(f"Invalid withdrawal_methods query: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error querying withdrawal_methodss: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.get("/{id}", response_model=Withdrawal_methodsResponse)
async def get_withdrawal_methods(
    id: int,
    fields: str = Query(None, description="Comma-separated list of fields to return"),
    db: AsyncSession = Depends(get_db),
):
    """Get a single withdrawal_methods by ID"""
    logger.debug(f"Fetching withdrawal_methods with id: {id}, fields={fields}")
    
    service = Withdrawal_methodsService(db)
    try:
        result = await service.get_by_id(id)
        if not result:
            logger.warning(f"Withdrawal_methods with id {id} not found")
            raise HTTPException(status_code=404, detail="Withdrawal_methods not found")
        
        return result
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching withdrawal_methods {id}: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.post("", response_model=Withdrawal_methodsResponse, status_code=201)
async def create_withdrawal_methods(
    data: Withdrawal_methodsData,
    db: AsyncSession = Depends(get_db),
):
    """Create a new withdrawal_methods"""
    logger.debug(f"Creating new withdrawal_methods with data: {data}")
    
    service = Withdrawal_methodsService(db)
    try:
        result = await service.create(data.model_dump())
        if not result:
            raise HTTPException(status_code=400, detail="Failed to create withdrawal_methods")
        
        logger.info(f"Withdrawal_methods created successfully with id: {result.id}")
        return result
    except ValueError as e:
        logger.error(f"Validation error creating withdrawal_methods: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error creating withdrawal_methods: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.post("/batch", response_model=List[Withdrawal_methodsResponse], status_code=201)
async def create_withdrawal_methodss_batch(
    request: Withdrawal_methodsBatchCreateRequest,
    db: AsyncSession = Depends(get_db),
):
    """Create multiple withdrawal_methodss in a single request"""
    logger.debug(f"Batch creating {len(request.items)} withdrawal_methodss")
    
    service = Withdrawal_methodsService(db)
    results = []
    
    try:
        for item_data in request.items:
            result = await service.create(item_data.model_dump())
            if result:
                results.append(result)
        
        logger.info(f"Batch created {len(results)} withdrawal_methodss successfully")
        return results
    except Exception as e:
        await db.rollback()
        logger.error(f"Error in batch create: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Batch create failed: {str(e)}")


@router.put("/batch", response_model=List[Withdrawal_methodsResponse])
async def update_withdrawal_methodss_batch(
    request: Withdrawal_methodsBatchUpdateRequest,
    db: AsyncSession = Depends(get_db),
):
    """Update multiple withdrawal_methodss in a single request"""
    logger.debug(f"Batch updating {len(request.items)} withdrawal_methodss")
    
    service = Withdrawal_methodsService(db)
    results = []
    
    try:
        for item in request.items:
            # Only include non-None values for partial updates
            update_dict = {k: v for k, v in item.updates.model_dump().items() if v is not None}
            result = await service.update(item.id, update_dict)
            if result:
                results.append(result)
        
        logger.info(f"Batch updated {len(results)} withdrawal_methodss successfully")
        return results
    except Exception as e:
        await db.rollback()
        logger.error(f"Error in batch update: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Batch update failed: {str(e)}")


@router.put("/{id}", response_model=Withdrawal_methodsResponse)
async def update_withdrawal_methods(
    id: int,
    data: Withdrawal_methodsUpdateData,
    db: AsyncSession = Depends(get_db),
):
    """Update an existing withdrawal_methods"""
    logger.debug(f"Updating withdrawal_methods {id} with data: {data}")

    service = Withdrawal_methodsService(db)
    try:
        # Only include non-None values for partial updates
        update_dict = {k: v for k, v in data.model_dump().items() if v is not None}
        result = await service.update(id, update_dict)
        if not result:
            logger.warning(f"Withdrawal_methods with id {id} not found for update")
            raise HTTPException(status_code=404, detail="Withdrawal_methods not found")
        
        logger.info(f"Withdrawal_methods {id} updated successfully")
        return result
    except HTTPException:
        raise
    except ValueError as e:
        logger.error(f"Validation error updating withdrawal_methods {id}: {str(e)}")
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error updating withdrawal_methods {id}: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@router.delete("/batch")
async def delete_withdrawal_methodss_batch(
    request: Withdrawal_methodsBatchDeleteRequest,
    db: AsyncSession = Depends(get_db),
):
    """Delete multiple withdrawal_methodss by their IDs"""
    logger.debug(f"Batch deleting {len(request.ids)} withdrawal_methodss")
    
    service = Withdrawal_methodsService(db)
    deleted_count = 0
    
    try:
        for item_id in request.ids:
            success = await service.delete(item_id)
            if success:
                deleted_count += 1
        
        logger.info(f"Batch deleted {deleted_count} withdrawal_methodss successfully")
        return {"message": f"Successfully deleted {deleted_count} withdrawal_methodss", "deleted_count": deleted_count}
    except Exception as e:
        await db.rollback()
        logger.error(f"Error in batch delete: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Batch delete failed: {str(e)}")


@router.delete("/{id}")
async def delete_withdrawal_methods(
    id: int,
    db: AsyncSession = Depends(get_db),
):
    """Delete a single withdrawal_methods by ID"""
    logger.debug(f"Deleting withdrawal_methods with id: {id}")
    
    service = Withdrawal_methodsService(db)
    try:
        success = await service.delete(id)
        if not success:
            logger.warning(f"Withdrawal_methods with id {id} not found for deletion")
            raise HTTPException(status_code=404, detail="Withdrawal_methods not found")
        
        logger.info(f"Withdrawal_methods {id} deleted successfully")
        return {"message": "Withdrawal_methods deleted successfully", "id": id}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error deleting withdrawal_methods {id}: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")