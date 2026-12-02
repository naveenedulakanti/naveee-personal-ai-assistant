"""Personal local tools that give your Gemini agent real capabilities on your laptop.

Why this file exists:
A plain chatbot can only output text. Giving Gemini Python functions ("tools")
turns it into an AI agent that can take real actions—like saving notes,
managing a to-do list, or computing exact math—and use the results in its reply.
"""

from __future__ import annotations

import ast
import json
import operator
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path
import re
import uuid
import xml.etree.ElementTree as ET

import requests

DATA_DIR = Path(__file__).resolve().parent / "data"
NOTES_DIR = DATA_DIR / "notes"
TODOS_FILE = DATA_DIR / "todos.json"


def _ensure_storage() -> None:
    """Create local data folders if they do not exist yet."""
    NOTES_DIR.mkdir(parents=True, exist_ok=True)
    if not TODOS_FILE.exists():
        TODOS_FILE.write_text("[]", encoding="utf-8")


def _safe_note_path(title_or_filename: str) -> Path:
    """Convert a note title/filename into a safe path inside data/notes/."""
    _ensure_storage()
    stem = Path(title_or_filename).stem
    safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "_", stem).strip("_").lower()
    if not safe_name:
        safe_name = "untitled_note"
    return NOTES_DIR / f"{safe_name}.md"


def get_current_datetime() -> str:
    """Get the current local date, day of week, and time from your laptop."""
    now = datetime.now().astimezone()
    return now.strftime("%A, %B %d, %Y at %I:%M %p (%Z)")


def save_note(title: str, content: str) -> str:
    """Save a personal Markdown note locally inside data/notes/.

    Args:
        title: Short title for the note (used to name the file).
        content: Full text or Markdown body of the note.
    """
    path = _safe_note_path(title)
    body = f"# {title.strip()}\n\n{content.strip()}\n"
    path.write_text(body, encoding="utf-8")
    return f"Saved note to '{path.name}'."


def list_notes() -> str:
    """List all personal notes currently saved in data/notes/."""
    _ensure_storage()
    files = sorted(NOTES_DIR.glob("*.md"))
    if not files:
        return "You have no saved notes yet."
    return "Saved notes:\n" + "\n".join(f"- {f.name}" for f in files)


def read_note(filename: str) -> str:
    """Read the contents of a saved personal note from data/notes/.

    Args:
        filename: Note title or filename (e.g. 'meeting_ideas.md').
    """
    path = _safe_note_path(filename)
    if not path.exists():
        return f"Note '{path.name}' was not found."
    return path.read_text(encoding="utf-8")


def _safe_note_id(note_id: str) -> str:
    """Sanitize a note identifier to stay strictly within data/notes/."""
    stem = Path(note_id).stem
    safe = re.sub(r"[^a-zA-Z0-9_-]+", "_", stem).strip("_")
    if not safe:
        raise ValueError("Invalid note id")
    return safe


def _parse_note_file(path: Path) -> dict[str, str]:
    """Read a Markdown note file into id, title, content, and updated_at."""
    raw = path.read_text(encoding="utf-8")
    lines = raw.splitlines()
    if lines and lines[0].startswith("# "):
        title = lines[0][2:].strip() or "Untitled Note"
        body = "\n".join(lines[1:]).lstrip("\n")
    else:
        title = path.stem.replace("_", " ").title()
        body = raw
    updated_at = datetime.fromtimestamp(path.stat().st_mtime).isoformat(timespec="seconds")
    return {
        "id": path.stem,
        "title": title,
        "content": body,
        "updated_at": updated_at,
    }


def load_notes_list() -> list[dict[str, str]]:
    """Return all saved notes ordered by most recently modified."""
    _ensure_storage()
    notes = [_parse_note_file(p) for p in NOTES_DIR.glob("*.md")]
    notes.sort(key=lambda n: n["updated_at"], reverse=True)
    return notes


def create_note_item(title: str = "Untitled Note", content: str = "") -> dict[str, str]:
    """Create and persist a new note file."""
    _ensure_storage()
    note_id = f"note_{uuid.uuid4().hex[:10]}"
    clean_title = (title or "Untitled Note").strip() or "Untitled Note"
    path = NOTES_DIR / f"{note_id}.md"
    path.write_text(f"# {clean_title}\n\n{content}", encoding="utf-8")
    return _parse_note_file(path)


def update_note_item(note_id: str, title: str, content: str) -> dict[str, str]:
    """Update an existing note file on disk (used for auto-save)."""
    _ensure_storage()
    safe_id = _safe_note_id(note_id)
    path = NOTES_DIR / f"{safe_id}.md"
    if not path.exists():
        raise FileNotFoundError(f"Note '{safe_id}' not found")
    clean_title = (title or "Untitled Note").strip() or "Untitled Note"
    path.write_text(f"# {clean_title}\n\n{content}", encoding="utf-8")
    return _parse_note_file(path)


def delete_note_item(note_id: str) -> None:
    """Delete a note file from disk."""
    _ensure_storage()
    safe_id = _safe_note_id(note_id)
    (NOTES_DIR / f"{safe_id}.md").unlink(missing_ok=True)


def load_todos_list() -> list[dict]:
    """Load all to-do items and ensure each has a stable id and reminder field."""
    _ensure_storage()
    try:
        todos = json.loads(TODOS_FILE.read_text(encoding="utf-8"))
    except Exception:
        todos = []
    changed = False
    for item in todos:
        if not item.get("id"):
            item["id"] = uuid.uuid4().hex[:10]
            changed = True
        if "reminder" not in item:
            item["reminder"] = ""
            changed = True
    if changed:
        TODOS_FILE.write_text(json.dumps(todos, indent=2), encoding="utf-8")
    return todos


def create_todo_item(task: str, reminder: str = "") -> dict:
    """Add and persist a new to-do item."""
    clean_task = task.strip()
    if not clean_task:
        raise ValueError("Task text cannot be empty")
    todos = load_todos_list()
    item = {
        "id": uuid.uuid4().hex[:10],
        "task": clean_task,
        "done": False,
        "reminder": reminder.strip(),
        "created_at": datetime.now().isoformat(timespec="seconds"),
    }
    todos.append(item)
    TODOS_FILE.write_text(json.dumps(todos, indent=2), encoding="utf-8")
    return item


def update_todo_item(
    todo_id: str,
    task: str | None = None,
    done: bool | None = None,
    reminder: str | None = None,
) -> dict:
    """Update fields on an existing to-do item and save immediately."""
    todos = load_todos_list()
    for item in todos:
        if item.get("id") == todo_id:
            if task is not None:
                clean = task.strip()
                if not clean:
                    raise ValueError("Task text cannot be empty")
                item["task"] = clean
            if done is not None:
                item["done"] = bool(done)
            if reminder is not None:
                item["reminder"] = reminder.strip()
            TODOS_FILE.write_text(json.dumps(todos, indent=2), encoding="utf-8")
            return item
    raise FileNotFoundError(f"To-do '{todo_id}' not found")


def delete_todo_item(todo_id: str) -> None:
    """Remove a to-do item from local storage."""
    todos = load_todos_list()
    remaining = [item for item in todos if item.get("id") != todo_id]
    TODOS_FILE.write_text(json.dumps(remaining, indent=2), encoding="utf-8")


def add_todo(task: str) -> str:
    """Add a new task to your personal local to-do list.

    Args:
        task: Description of the task to remember.
    """
    item = create_todo_item(task)
    todos = load_todos_list()
    return f"Added to-do #{len(todos)}: {item['task']}"


def list_todos() -> str:
    """List all tasks in your personal local to-do list."""
    todos = load_todos_list()
    if not todos:
        return "Your to-do list is empty."
    lines = []
    for idx, item in enumerate(todos, start=1):
        mark = "[x]" if item.get("done") else "[ ]"
        rem = f" (Reminder: {item['reminder']})" if item.get("reminder") else ""
        lines.append(f"{idx}. {mark} {item.get('task', '')}{rem}")
    return "\n".join(lines)


def complete_todo(task_number: int) -> str:
    """Mark a task in your personal to-do list as completed.

    Args:
        task_number: 1-based number of the task from list_todos().
    """
    todos = load_todos_list()
    idx = task_number - 1
    if idx < 0 or idx >= len(todos):
        return f"Invalid task number {task_number}. You currently have {len(todos)} task(s)."
    todos[idx]["done"] = True
    TODOS_FILE.write_text(json.dumps(todos, indent=2), encoding="utf-8")
    return f"Marked task #{task_number} as completed: {todos[idx]['task']}"


_ALLOWED_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}


def _eval_ast(node: ast.AST) -> float:
    if isinstance(node, ast.Expression):
        return _eval_ast(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return node.value
    if isinstance(node, ast.BinOp) and type(node.op) in _ALLOWED_OPS:
        return _ALLOWED_OPS[type(node.op)](_eval_ast(node.left), _eval_ast(node.right))
    if isinstance(node, ast.UnaryOp) and type(node.op) in _ALLOWED_OPS:
        return _ALLOWED_OPS[type(node.op)](_eval_ast(node.operand))
    raise ValueError("Unsupported math expression")


def calculate(expression: str) -> str:
    """Safely evaluate an arithmetic math expression (e.g., '(125 * 1.18) / 4').

    Args:
        expression: Standard arithmetic expression using +, -, *, /, //, %, **.
    """
    try:
        tree = ast.parse(expression.strip(), mode="eval")
        result = _eval_ast(tree)
        return f"{expression.strip()} = {result}"
    except Exception as exc:
        return f"Could not evaluate '{expression}': {exc}"


class _TextExtractor(HTMLParser):
    """Strip HTML tags cleanly while skipping script/style blocks."""

    def __init__(self) -> None:
        super().__init__()
        self._skip = False
        self.chunks: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in ("script", "style", "noscript"):
            self._skip = True

    def handle_endtag(self, tag: str) -> None:
        if tag in ("script", "style", "noscript"):
            self._skip = False

    def handle_data(self, data: str) -> None:
        if not self._skip:
            cleaned = " ".join(data.split())
            if cleaned:
                self.chunks.append(cleaned)


def search_news(query: str, max_results: int = 6) -> str:
    """Search live news headlines and links using Google News RSS (free, no extra API key).

    Args:
        query: Topic or search keywords (e.g. 'AI news this week').
        max_results: Maximum number of news items to return (default 6).
    """
    try:
        resp = requests.get(
            "https://news.google.com/rss/search",
            params={"q": query, "hl": "en-US", "gl": "US", "ceid": "US:en"},
            headers={"User-Agent": "PersonalGeminiAgent/1.0"},
            timeout=10,
        )
        resp.raise_for_status()
        root = ET.fromstring(resp.text)
        items = root.findall(".//item")[: max(1, min(max_results, 10))]
        if not items:
            return f"No recent news results found for '{query}'."
        lines = [f"Recent news for '{query}':"]
        for i, item in enumerate(items, start=1):
            title = item.findtext("title") or "Untitled"
            pub_date = item.findtext("pubDate") or ""
            link = item.findtext("link") or ""
            lines.append(f"{i}. {title} ({pub_date})\n   URL: {link}")
        return "\n".join(lines)
    except Exception as exc:
        return f"News search failed: {exc}"


def search_wikipedia(query: str) -> str:
    """Search Wikipedia for background facts, definitions, and summaries.

    Args:
        query: Topic or entity to look up on Wikipedia.
    """
    try:
        headers = {"User-Agent": "PersonalGeminiAgent/1.0"}
        search_resp = requests.get(
            "https://en.wikipedia.org/w/api.php",
            params={
                "action": "query",
                "list": "search",
                "srsearch": query,
                "format": "json",
                "srlimit": 3,
            },
            headers=headers,
            timeout=10,
        )
        search_resp.raise_for_status()
        hits = search_resp.json().get("query", {}).get("search", [])
        if not hits:
            return f"No Wikipedia articles found for '{query}'."

        top_title = hits[0]["title"]
        summary_resp = requests.get(
            f"https://en.wikipedia.org/api/rest_v1/page/summary/{top_title.replace(' ', '_')}",
            headers=headers,
            timeout=10,
        )
        extract = ""
        page_url = f"https://en.wikipedia.org/wiki/{top_title.replace(' ', '_')}"
        if summary_resp.ok:
            summary_data = summary_resp.json()
            extract = summary_data.get("extract", "")
            page_url = summary_data.get("content_urls", {}).get("desktop", {}).get("page", page_url)

        other_titles = ", ".join(h["title"] for h in hits[1:])
        result = f"Wikipedia: {top_title}\nURL: {page_url}\n\n{extract}"
        if other_titles:
            result += f"\n\nRelated articles: {other_titles}"
        return result
    except Exception as exc:
        return f"Wikipedia lookup failed: {exc}"


def fetch_webpage(url: str) -> str:
    """Fetch and read the main text content of a public http/https webpage.

    Args:
        url: Full webpage URL starting with http:// or https://.
    """
    if not url.startswith(("http://", "https://")):
        return "Invalid URL: must start with http:// or https://"
    try:
        resp = requests.get(
            url,
            headers={"User-Agent": "PersonalGeminiAgent/1.0"},
            timeout=12,
        )
        resp.raise_for_status()
        parser = _TextExtractor()
        parser.feed(resp.text)
        text = " ".join(parser.chunks)
        if len(text) > 6000:
            text = text[:6000] + "\n...[truncated]"
        return text or "Page loaded, but no readable text was found."
    except Exception as exc:
        return f"Could not fetch '{url}': {exc}"


# List of functions exposed to Gemini when Smart Agent (Tools) mode is active.
PERSONAL_TOOLS = [
    get_current_datetime,
    save_note,
    list_notes,
    read_note,
    add_todo,
    list_todos,
    complete_todo,
    calculate,
    search_news,
    search_wikipedia,
    fetch_webpage,
]
