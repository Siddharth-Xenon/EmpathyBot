from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from app.schemas.chat import ChatRequest, ChatResponse
from app.services.llm.base_llm import BaseLLM
from app.api.dependencies import get_llm_service, get_current_user_id
from app.prompts.registry import get_prompt
from app.security import JWTError, decode_access_token
from google.genai.errors import APIError

router = APIRouter()


@router.post("/", response_model=ChatResponse)
async def chat_endpoint(
    request: ChatRequest,
    llm_service: BaseLLM = Depends(get_llm_service),
    user_id: str = Depends(get_current_user_id),
):
    try:
        system_prompt = get_prompt(request.prompt_version)
        response_text = await llm_service.chat(
            messages=request.messages, system_prompt=system_prompt
        )
        return ChatResponse(
            response=response_text,
            model_used="default",
            prompt_version_used=request.prompt_version,
        )
    except APIError as e:
        raise HTTPException(status_code=502, detail=f"LLM Provider Error: {e.message}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Internal Error: {str(e)}")


@router.websocket("/ws")
async def websocket_chat(
    websocket: WebSocket, llm_service: BaseLLM = Depends(get_llm_service)
):
    # Browsers cannot set Authorization headers on the WebSocket handshake, so
    # the JWT is passed as a ?token= query parameter and validated before accept.
    token = websocket.query_params.get("token")
    if not token:
        await websocket.close(code=1008)  # policy violation
        return
    try:
        decode_access_token(token)
    except JWTError:
        await websocket.close(code=1008)
        return

    await websocket.accept()
    try:
        while True:
            data = await websocket.receive_json()
            try:
                # Validate incoming data using ChatRequest schema
                request = ChatRequest(**data)
                system_prompt = get_prompt(request.prompt_version)

                response_text = await llm_service.chat(
                    messages=request.messages, system_prompt=system_prompt
                )

                response = {
                    "response": response_text,
                    "prompt_version_used": request.prompt_version,
                }
                await websocket.send_json(response)
            except Exception as validation_err:
                await websocket.send_json({"error": str(validation_err)})
    except WebSocketDisconnect:
        pass  # Client disconnected
