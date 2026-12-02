"""Core Gemini AI Agent logic.

Why this file exists:
It connects your Python backend to Google's Gemini API, remembers multi-turn
conversations, handles file/image attachments, enables Google Search grounding
or local personal tools, and saves chat sessions locally.
"""

from __future__ import annotations

import json
import os
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from google import genai
from google.genai import errors, types

from tools import DATA_DIR, PERSONAL_TOOLS

SESSIONS_DIR = DATA_DIR / "sessions"

AVAILABLE_MODELS = [
    "gemini-3.6-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-3.7-flash",
    "gemini-3.8-flash",
]

DEFAULT_SYSTEM_INSTRUCTION = (
    "You are a helpful, intelligent personal AI assistant powered by Gemini, "
    "running locally on the user's laptop. Respond clearly using clean Markdown "
    "(headings, bullet points, tables, and fenced code blocks with language tags "
    "when helpful). Be accurate, honest when you are unsure, and concise unless "
    "the user asks for a deep explanation."
)


class PersonalGeminiAgent:
    """Manages Gemini API calls, conversation memory, tools, and local chat history."""

    def __init__(self) -> None:
        load_dotenv(override=True)
        api_key = os.getenv("GEMINI_API_KEY", "").strip()
        if not api_key or api_key == "your_gemini_api_key_here":
            raise RuntimeError(
                "GEMINI_API_KEY is missing or still set to the placeholder in .env"
            )

        self.default_model = os.getenv("GEMINI_MODEL", "gemini-3.6-flash").strip() or "gemini-3.6-flash"
        self.client = genai.Client(api_key=api_key)
        SESSIONS_DIR.mkdir(parents=True, exist_ok=True)

    def _session_path(self, session_id: str) -> Path:
        safe_id = "".join(ch for ch in session_id if ch.isalnum() or ch in ("-", "_"))
        if not safe_id:
            raise ValueError("Invalid session id")
        return SESSIONS_DIR / f"{safe_id}.json"

    def list_sessions(self) -> list[dict[str, Any]]:
        """Return saved chat summaries ordered newest-first."""
        sessions = []
        for path in SESSIONS_DIR.glob("*.json"):
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                sessions.append(
                    {
                        "id": data["id"],
                        "title": data.get("title", "New Chat"),
                        "updated_at": data.get("updated_at", ""),
                        "message_count": len(data.get("messages", [])),
                    }
                )
            except Exception:
                continue
        sessions.sort(key=lambda s: s["updated_at"], reverse=True)
        return sessions

    def create_session(self, title: str = "New Chat") -> dict[str, Any]:
        """Create and persist a new empty chat session."""
        session_id = uuid.uuid4().hex[:12]
        now = datetime.now().isoformat(timespec="seconds")
        session = {
            "id": session_id,
            "title": title,
            "created_at": now,
            "updated_at": now,
            "messages": [],
        }
        self._session_path(session_id).write_text(
            json.dumps(session, indent=2), encoding="utf-8"
        )
        return session

    def get_session(self, session_id: str) -> dict[str, Any]:
        """Load a saved session from disk."""
        path = self._session_path(session_id)
        if not path.exists():
            raise FileNotFoundError(f"Session '{session_id}' not found")
        return json.loads(path.read_text(encoding="utf-8"))

    def delete_session(self, session_id: str) -> None:
        """Delete a saved session from disk."""
        path = self._session_path(session_id)
        path.unlink(missing_ok=True)

    def _build_history(self, messages: list[dict[str, Any]]) -> list[types.Content]:
        """Convert stored chat messages into Gemini Content turns for multi-turn memory."""
        history: list[types.Content] = []
        for msg in messages:
            role = "model" if msg.get("role") == "assistant" else "user"
            text = msg.get("text", "")
            attachments = msg.get("attachments", [])
            if attachments and role == "user":
                note = ", ".join(attachments)
                text = f"{text}\n[Previously attached files: {note}]".strip()
            if text:
                history.append(
                    types.Content(role=role, parts=[types.Part.from_text(text=text)])
                )
        return history

    def _build_config(self, mode: str) -> types.GenerateContentConfig:
        """Build the Gemini config according to the selected agent mode."""
        tools: list[Any] | None = None
        instruction = DEFAULT_SYSTEM_INSTRUCTION

        if mode == "search":
            tools = [types.Tool(google_search=types.GoogleSearch())]
            instruction += (
                " You have Google Search grounding enabled: use live search "
                "whenever the user asks about recent events, live facts, or things "
                "that benefit from up-to-date verification."
            )
        elif mode == "tools":
            tools = PERSONAL_TOOLS
            instruction += (
                " You have personal-agent tools enabled: local notes, to-do list, "
                "current date/time, calculator, live news search (search_news), "
                "Wikipedia lookup (search_wikipedia), and webpage reader (fetch_webpage). "
                "Use them whenever the user asks about recent news, facts, webpages, "
                "notes, tasks, time, or math, and cite URLs returned by tools."
            )

        return types.GenerateContentConfig(
            system_instruction=instruction,
            tools=tools,
        )

    def _extract_sources(self, response: Any) -> list[dict[str, str]]:
        """Extract clickable web citation sources when Google Search grounding runs."""
        sources: list[dict[str, str]] = []
        seen_urls: set[str] = set()
        candidates = getattr(response, "candidates", None) or []
        if not candidates:
            return sources
        grounding = getattr(candidates[0], "grounding_metadata", None)
        chunks = getattr(grounding, "grounding_chunks", None) or []
        for chunk in chunks:
            web = getattr(chunk, "web", None)
            uri = getattr(web, "uri", None) if web else None
            title = getattr(web, "title", None) if web else None
            if uri and uri not in seen_urls:
                seen_urls.add(uri)
                sources.append({"title": title or uri, "url": uri})
        return sources

    def _extract_tool_calls(self, response: Any) -> list[str]:
        """List which local tools Gemini invoked during automatic function calling."""
        called: list[str] = []
        afc_history = getattr(response, "automatic_function_calling_history", None) or []
        for content in afc_history:
            for part in getattr(content, "parts", None) or []:
                fc = getattr(part, "function_call", None)
                if fc and getattr(fc, "name", None):
                    called.append(fc.name)
        return called

    def chat(
        self,
        session_id: str,
        user_message: str,
        mode: str = "search",
        model: str | None = None,
        attachments: list[tuple[str, str, bytes]] | None = None,
    ) -> dict[str, Any]:
        """Send a user message (plus optional files) to Gemini and save the turn.

        Args:
            session_id: Active chat session ID.
            user_message: User's prompt text.
            mode: 'search' (Google Search), 'tools' (personal laptop tools), or 'chat'.
            model: Optional Gemini model name override.
            attachments: Optional list of (filename, mime_type, raw_bytes).
        """
        session = self.get_session(session_id)
        chosen_model = (model or self.default_model).strip()
        history = self._build_history(session["messages"])
        config = self._build_config(mode)

        parts: list[Any] = []
        attachment_names: list[str] = []
        if user_message.strip():
            parts.append(user_message.strip())

        for filename, mime_type, raw_bytes in attachments or []:
            attachment_names.append(filename)
            if mime_type.startswith("text/") or mime_type in (
                "application/json",
                "application/javascript",
                "application/xml",
            ):
                decoded = raw_bytes.decode("utf-8", errors="replace")
                parts.append(f"\n--- Attached file: {filename} ---\n{decoded}\n")
            else:
                parts.append(types.Part.from_bytes(data=raw_bytes, mime_type=mime_type))

        if not parts:
            raise ValueError("Please enter a message or attach a file.")

        effective_mode = mode
        actual_model = chosen_model
        fallback_models = [chosen_model] + [
            m for m in ("gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3.6-flash") if m != chosen_model
        ]

        response = None
        last_exc: Exception | None = None

        for candidate_model in fallback_models:
            try:
                chat_session = self.client.chats.create(
                    model=candidate_model,
                    config=config,
                    history=history,
                )
                response = chat_session.send_message(parts)
                actual_model = candidate_model
                break
            except errors.APIError as exc:
                last_exc = exc
                status = getattr(exc, "code", None)
                # Free-tier keys often have 0 quota for Google Search grounding (429):
                # automatically retry with Smart Agent local/web tools.
                if status == 429 and effective_mode == "search":
                    effective_mode = "tools"
                    config = self._build_config("tools")
                    try:
                        chat_session = self.client.chats.create(
                            model=candidate_model,
                            config=config,
                            history=history,
                        )
                        response = chat_session.send_message(parts)
                        actual_model = candidate_model
                        break
                    except errors.APIError as fb_exc:
                        last_exc = fb_exc
                        status = getattr(fb_exc, "code", None)

                # If a model is temporarily busy (503) or rate-limited (429), try next fallback model.
                if status in (503, 429):
                    continue
                raise RuntimeError(f"Gemini API error ({status}): {exc.message}") from exc
            except Exception as exc:
                raise RuntimeError(
                    f"Could not reach Gemini API ({type(exc).__name__}: {exc}). "
                    "Please check your internet connection and try again."
                ) from exc

        if response is None:
            status = getattr(last_exc, "code", None)
            if status == 503:
                raise RuntimeError(
                    "Gemini models are temporarily busy (503). Please wait a moment and try again."
                ) from last_exc
            if status == 429:
                raise RuntimeError(
                    "Rate limit reached across available models (429). Please wait a few seconds and retry."
                ) from last_exc
            raise RuntimeError(f"Gemini API error: {last_exc}") from last_exc

        reply_text = response.text or "(No text returned by the model.)"
        sources = self._extract_sources(response)
        tools_used = self._extract_tool_calls(response)
        now = datetime.now().isoformat(timespec="seconds")

        user_entry = {
            "role": "user",
            "text": user_message.strip(),
            "attachments": attachment_names,
            "timestamp": now,
        }
        assistant_entry = {
            "role": "assistant",
            "text": reply_text,
            "model": actual_model,
            "mode": effective_mode,
            "sources": sources,
            "tools_used": tools_used,
            "timestamp": now,
        }

        session["messages"].append(user_entry)
        session["messages"].append(assistant_entry)
        session["updated_at"] = now

        # Auto-name the chat from the first message just like Gemini does
        if session.get("title") == "New Chat" and user_message.strip():
            clean_title = " ".join(user_message.strip().split())
            session["title"] = (clean_title[:42] + "...") if len(clean_title) > 42 else clean_title

        self._session_path(session_id).write_text(
            json.dumps(session, indent=2), encoding="utf-8"
        )
        return assistant_entry
