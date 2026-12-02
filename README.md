# Naveee's Personal AI Assistant

A personal, locally hosted AI assistant powered by the **Google Gemini API**, built with **Python**, **FastAPI**, and a clean **Light / Dark** web interface.

## Features

- **Gemini AI Chat (`agent.py`):** Multi-turn conversation memory, model switching (`gemini-3.6-flash`, `gemini-3.5-flash-lite`, etc.), automatic model fallback on temporary `503`/`429` errors, and file/image uploads.
- **Built-in Tools (`tools.py`):**
  - Live news search (`search_news`), Wikipedia lookup (`search_wikipedia`), and public webpage reader (`fetch_webpage`).
  - Safe math calculator (`calculate`) and local date/time (`get_current_datetime`).
  - AI-assisted personal notes & to-do tools.
- **Distraction-Free Notepad:** Create, edit, copy/paste, and delete notes in the sidebar with automatic saving (`data/notes/`).
- **To-Do List / Task Manager:** Add tasks and optional reminders, edit/delete tasks, check off completed items, and view pending vs. completed tasks (`data/todos.json`).
- **Light & Dark Mode:** Toggle seamlessly between Light and Dark themes right from the top bar.
- **Privacy First:** Your `.env` API key, `.venv/`, and personal `data/` (chats, notes, to-dos) are excluded via `.gitignore` and stay strictly on your laptop.

## Project Structure

```text
.
├── app.py              # FastAPI server & REST endpoints
├── agent.py            # Gemini client, chat memory, & fallback logic
├── tools.py            # Local tools, Notes & To-Do persistence helpers
├── requirements.txt    # Python dependencies
├── .env.example        # Safe template for environment variables
├── .gitignore          # Protects .env, .venv/, and personal data/
└── static/
    ├── index.html      # Web UI layout
    ├── style.css       # Light & Dark mode styling
    └── app.js          # Frontend state, Notepad auto-save, To-Do & chat UI
```

## Setup & Run Locally

1. **Clone the repository**
   ```bash
   git clone <your-repo-url>
   cd "AI Agent"
   ```

2. **Create and activate a virtual environment**
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```

3. **Install dependencies**
   ```powershell
   pip install -r requirements.txt
   ```

4. **Configure your Gemini API key**
   Copy `.env.example` to `.env` and add your key from [Google AI Studio](https://aistudio.google.com/apikey):
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-3.6-flash
   ```

5. **Start the local server**
   ```powershell
   python -m uvicorn app:app --host 127.0.0.1 --port 8000
   ```
   Open **http://127.0.0.1:8000** in your browser.
