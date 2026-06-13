from datetime import datetime
from typing import List

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException

from app.api.dependencies import get_current_user_id
from app.database import get_database
from app.models.template import (NoteTemplate, NoteTemplateCreate,
                                 NoteTemplateUpdate)

router = APIRouter()


async def _get_templates_collection():
    """Get the MongoDB collection for Note Templates."""
    db = await get_database()
    return db["templates"]


@router.post(
    "/",
    summary="Create a new template",
    description=(
        "Creates a new Note Template. Templates dictate the format of "
        "the AI-generated documentation by defining sections like 'Subjective', "
        "'Objective', etc. If `is_default` is set to true, it overriding any "
        "existing default templates."
    ),
    response_description="The newly created Note Template.",
    response_model=NoteTemplate,
)
async def create_template(
    data: NoteTemplateCreate,
    user_id: str = Depends(get_current_user_id),
):
    """
    **Request body:**
    - `name` (str, required): Template name (e.g. 'SOAP', 'DAP').
    - `description` (str, optional): A brief explanation of the template.
    - `sections` (List[TemplateSection], required): The individual sections (max 10).
    - `is_default` (bool, optional): Whether this template should be the default for all documentation features.
    """
    collection = await _get_templates_collection()

    # If this is set as default, unset other defaults (scoped to this therapist)
    if data.is_default:
        await collection.update_many(
            {"user_id": user_id, "is_default": True}, {"$set": {"is_default": False}}
        )

    template_dict = data.model_dump()
    template_dict["user_id"] = user_id
    template_dict["created_at"] = datetime.utcnow()
    template_dict["updated_at"] = datetime.utcnow()

    result = await collection.insert_one(template_dict)
    template_dict["_id"] = str(result.inserted_id)
    return template_dict


@router.get(
    "/",
    summary="List all templates",
    description="Returns all Note Templates configured by the current therapist, sorted by newest first.",
    response_description="List of all available templates",
    response_model=List[NoteTemplate],
)
async def list_templates(user_id: str = Depends(get_current_user_id)):
    """List the current therapist's templates."""
    collection = await _get_templates_collection()
    cursor = collection.find({"user_id": user_id}).sort("created_at", -1)
    templates = []
    async for doc in cursor:
        doc["_id"] = str(doc["_id"])
        templates.append(doc)
    return templates


@router.get(
    "/{template_id}",
    summary="Get a template by ID",
    description="Retrieves the full details of a currently stored Note Template.",
    response_description="The requested template",
    response_model=NoteTemplate,
    responses={
        400: {"description": "Invalid template ID format."},
        404: {"description": "Template not found."},
    },
)
async def get_template(
    template_id: str,
    user_id: str = Depends(get_current_user_id),
):
    """
    Get a template by ID.

    **Path parameters:**
    - `template_id` (str, required): The ID of the template to retrieve.
    """
    collection = await _get_templates_collection()
    try:
        doc = await collection.find_one(
            {"_id": ObjectId(template_id), "user_id": user_id}
        )
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid template ID")

    if not doc:
        raise HTTPException(status_code=404, detail="Template not found")

    doc["_id"] = str(doc["_id"])
    return doc


@router.put(
    "/{template_id}",
    summary="Update a template",
    description="Updates an existing Note Template. Only the fields provided in the request body will be changed.",
    response_description="The updated template",
    response_model=NoteTemplate,
    responses={
        400: {
            "description": "Invalid template ID format or no fields provided for update."
        },
        404: {"description": "Template not found."},
    },
)
async def update_template(
    template_id: str,
    data: NoteTemplateUpdate,
    user_id: str = Depends(get_current_user_id),
):
    """
    Update a template.

    **Path parameters:**
    - `template_id` (str, required): The ID of the template to update.
    """
    collection = await _get_templates_collection()

    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    if not update_data:
        raise HTTPException(status_code=400, detail="No fields provided for update")

    # If this is set as default, unset other defaults (scoped to this therapist)
    if data.is_default:
        await collection.update_many(
            {
                "user_id": user_id,
                "_id": {"$ne": ObjectId(template_id)},
                "is_default": True,
            },
            {"$set": {"is_default": False}},
        )

    update_data["updated_at"] = datetime.utcnow()

    try:
        result = await collection.update_one(
            {"_id": ObjectId(template_id), "user_id": user_id}, {"$set": update_data}
        )
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid template ID")

    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Template not found")

    return await get_template(template_id, user_id)


@router.delete(
    "/{template_id}",
    summary="Delete a template",
    description="Completely removes a Note Template.",
    response_description="Success message",
    responses={
        400: {"description": "Invalid template ID format."},
        404: {"description": "Template not found."},
    },
)
async def delete_template(
    template_id: str,
    user_id: str = Depends(get_current_user_id),
):
    """
    Delete a Note Template by its given ID.

    **Path parameters:**
    - `template_id` (str, required): The ID of the template to delete.
    """
    collection = await _get_templates_collection()
    try:
        result = await collection.delete_one(
            {"_id": ObjectId(template_id), "user_id": user_id}
        )
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid template ID")

    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Template not found")

    return {"status": "success"}
