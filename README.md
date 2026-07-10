# AI-First CRM · HCP Module — Log Interaction Screen

A runnable version of the prototype: a React/Redux form on the left, a LangGraph-powered
AI assistant on the right (typed or voice), and a FastAPI backend that does the real
extraction work with an LLM.

```
hcp-crm-project/
├── backend/    FastAPI + LangGraph agent (Python)
└── frontend/   React + Redux UI (Vite)
```

## What you'll need

- **Node.js 18+** and **npm** (for the frontend)
- **Python 3.10+** (for the backend)
- A free **Groq API key** — sign up at https://console.groq.com and create a key.
  This project uses Groq to run `gemma2-9b-it` (and `llama-3.3-70b-versatile` as a
  fallback), as specified in the design doc.

The database defaults to SQLite so there's nothing to install — a file called
`hcp_crm.db` is created automatically the first time the backend runs. See the
bottom of this file if you want to point it at Postgres or MySQL instead.

---

## 1. Backend setup (FastAPI + LangGraph)

Open a terminal in the project folder:

```bash
cd backend
python3 -m venv venv
source venv/bin/activate        # on Windows: venv\Scripts\activate

pip install -r requirements.txt

cp .env.example .env             # on Windows: copy .env.example .env
```

Now open `backend/.env` in any text editor and paste in your Groq key:

```
GROQ_API_KEY=gsk_your_real_key_here
```

Start the API server:

```bash
uvicorn app.main:app --reload --port 8000
```

You should see `Uvicorn running on http://127.0.0.1:8000`. Leave this terminal open.

Quick check it's alive — open http://localhost:8000/api/health in a browser; it
should return `{"status":"ok"}`. You can also see the interactive API docs at
http://localhost:8000/docs.

---

## 2. Frontend setup (React + Redux)

Open a **second** terminal in the project folder:

```bash
cd frontend
npm install

cp .env.example .env             # on Windows: copy .env.example .env
```

The default `.env` already points at `http://localhost:8000`, which matches the
backend above — you only need to change it if you run the backend on a different
port or host.

Start the dev server:

```bash
npm run dev
```

Open the URL it prints (usually **http://localhost:5173**) in Chrome or Edge.

---

## 3. Using it

- Type a sentence like *"Met Dr. Teja in Bengaluru today at 7am, went well"* into
  the AI Assistant panel and hit Send — it calls your backend, which runs the
  LangGraph agent, which calls the LLM and fills in the form on the left.
- Or click the **mic button** and just talk — it'll transcribe your speech and send
  it automatically once you stop talking. Voice input needs microphone permission
  and works best in Chrome or Edge (Safari/Firefox support is limited).
- Try *"Dr. Teja"* by itself — the mock HCP database has two matching doctors on
  purpose, so you can see the agent ask a clarifying question instead of guessing.
- Follow up with something like *"change the time to 8:30am"* — it edits the
  existing draft instead of starting over.

---

## Troubleshooting

**"I hit an error reaching the assistant service"** — almost always means either:
1. The backend isn't running (check the first terminal for errors), or
2. `GROQ_API_KEY` isn't set in `backend/.env`, or
3. The frontend's `VITE_API_BASE_URL` doesn't match where the backend is running.

**Mic button doesn't appear** — your browser doesn't support the Web Speech API.
Use Chrome or Edge.

**Mic button appears but nothing happens / "Microphone access was blocked"** —
your browser is blocking mic permission for `localhost`. Click the padlock/site
info icon in the address bar and allow the microphone, then reload the page.

**CORS errors in the browser console** — make sure you're opening the frontend
through `npm run dev` (http://localhost:5173), not by double-clicking `index.html`
as a file.

---

## Swapping SQLite for Postgres or MySQL

Edit `backend/.env` and change `DATABASE_URL`, e.g.:

```
# Postgres
DATABASE_URL=postgresql://user:password@localhost:5432/hcp_crm

# MySQL
DATABASE_URL=mysql+pymysql://user:password@localhost:3306/hcp_crm
```

For MySQL you'll also need the driver: `pip install pymysql`. For Postgres:
`pip install psycopg2-binary`. Add whichever one you need to
`backend/requirements.txt` and reinstall.

---

## What's a demo simplification vs. the full design

This scaffold is intentionally lean so it's easy to run locally. The full design
document (`AI_First_CRM_HCP_Module_Design.docx`) describes a richer version —
per-field audit logging, a real fuzzy/territory-scoped HCP lookup, a fuller
compliance rule set, and a calendar-integrated follow-up scheduler. The backend
here implements the same LangGraph node structure (resolve HCP → extract entities
→ compliance check → compose reply) with simplified logic inside each node, so
it's a faithful, working slice of the same architecture rather than a mockup.
