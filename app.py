"""Local FastAPI web server for your Personal Gemini AI Agent.

Why this file exists:
It connects your browser UI (HTML/CSS/JS) to your Python agent (agent.py)
over local HTTP endpoints running on http://127.0.0.1:8000.
"""

from __future__ import annotations

import json
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import uvicorn

from agent import AVAILABLE_MODELS, PersonalGeminiAgent
from tools import (
    create_note_item,
    create_todo_item,
    delete_note_item,
    delete_todo_item,
    load_notes_list,
    load_todos_list,
    update_note_item,
    update_todo_item,
)

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"

app = FastAPI(title="Naveee's Personal AI Assistant")


@app.middleware("http")
async def disable_static_cache(request: Request, call_next):
    """Prevent browsers from serving stale cached CSS/JS during local updates."""
    response = await call_next(request)
    if request.url.path == "/" or request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    return response


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

agent = PersonalGeminiAgent()


@app.get("/")
def serve_home() -> FileResponse:
    """Serve the main Web UI page."""
    return FileResponse(STATIC_DIR / "index.html")


class NotePayload(BaseModel):
    title: str = "Untitled Note"
    content: str = ""


class TodoCreatePayload(BaseModel):
    task: str
    reminder: str = ""


class TodoUpdatePayload(BaseModel):
    task: str | None = None
    done: bool | None = None
    reminder: str | None = None


@app.get("/api/config")
def get_config() -> dict:
    """Return available models for the Web UI selector."""
    return {
        "default_model": agent.default_model,
        "available_models": AVAILABLE_MODELS,
    }


@app.get("/api/sessions")
def list_sessions() -> dict:
    """List saved conversations for the sidebar."""
    return {"sessions": agent.list_sessions()}


@app.post("/api/sessions")
def create_session() -> dict:
    """Create a brand-new conversation."""
    return {"session": agent.create_session()}


@app.get("/api/sessions/{session_id}")
def get_session(session_id: str) -> dict:
    """Load all messages for a specific conversation."""
    try:
        return {"session": agent.get_session(session_id)}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: str) -> dict:
    """Delete a saved conversation."""
    try:
        agent.delete_session(session_id)
        return {"deleted": True}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/notes")
def list_notes_endpoint() -> dict:
    """List all saved Notepad notes."""
    return {"notes": load_notes_list()}


@app.post("/api/notes")
def create_note_endpoint(payload: NotePayload) -> dict:
    """Create a new Notepad note."""
    return {"note": create_note_item(payload.title, payload.content)}


@app.put("/api/notes/{note_id}")
def update_note_endpoint(note_id: str, payload: NotePayload) -> dict:
    """Update a Notepad note (used for auto-save as the user types)."""
    try:
        return {"note": update_note_item(note_id, payload.title, payload.content)}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.delete("/api/notes/{note_id}")
def delete_note_endpoint(note_id: str) -> dict:
    """Delete a Notepad note."""
    try:
        delete_note_item(note_id)
        return {"deleted": True}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/todos")
def list_todos_endpoint() -> dict:
    """List all personal to-do tasks."""
    return {"todos": load_todos_list()}


@app.post("/api/todos")
def create_todo_endpoint(payload: TodoCreatePayload) -> dict:
    """Create a new task or reminder."""
    try:
        return {"todo": create_todo_item(payload.task, payload.reminder)}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.put("/api/todos/{todo_id}")
def update_todo_endpoint(todo_id: str, payload: TodoUpdatePayload) -> dict:
    """Edit task text, reminder, or completion status."""
    try:
        return {
            "todo": update_todo_item(
                todo_id,
                task=payload.task,
                done=payload.done,
                reminder=payload.reminder,
            )
        }
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.delete("/api/todos/{todo_id}")
def delete_todo_endpoint(todo_id: str) -> dict:
    """Delete a personal to-do task."""
    delete_todo_item(todo_id)
    return {"deleted": True}


@app.get("/api/workspace")
def get_workspace_data() -> dict:
    """Return locally saved notes and to-do items."""
    return {"notes": load_notes_list(), "todos": load_todos_list()}


@app.post("/api/chat")
async def chat_endpoint(
    session_id: str = Form(...),
    message: str = Form(""),
    mode: str = Form("tools"),
    model: str = Form(""),
    files: list[UploadFile] = File(default=[]),
) -> dict:
    """Receive user text + optional uploaded files, run Gemini, and return the reply."""
    attachments: list[tuple[str, str, bytes]] = []
    for upload in files:
        raw = await upload.read()
        if raw:
            mime = upload.content_type or "application/octet-stream"
            attachments.append((upload.filename or "attachment", mime, raw))

    try:
        reply = agent.chat(
            session_id=session_id,
            user_message=message,
            mode=mode,
            model=model or None,
            attachments=attachments,
        )
        updated_session = agent.get_session(session_id)
        return {"reply": reply, "session": updated_session}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


if __name__ == "__main__":
    uvicorn.run("app:app", host="127.0.0.1", port=8000, reload=True)
