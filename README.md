# Nexus Desktop AI

Nexus Desktop AI is a production-grade, modular, floating AI desktop copilot designed to sit as a lightweight, intelligent operating layer on top of your desktop. Built with **Electron, React, Tailwind CSS, TypeScript, Node.js (Express), WebSockets, PostgreSQL, and ChromaDB**, it integrates screenshot visual reasoning, speech transcription, multi-agent task routing, and Playwright browser automation into a seamless experience.

---

## Key Features

1. **Floating Draggable Widget**: Draggable, glassmorphic floating bubble overlay using Electron transparent windows and CSS region dragging.
2. **AI Chat Drawer**: Collapsible sidebar drawer with markdown formatting, code syntax highlighting, and live streaming tokens.
3. **Screenshot Intelligence**: Uses Electron's `desktopCapturer` to grab the primary screen and pass it to GPT-4o Vision for explaining errors, analyzing designs, or parsing layouts.
4. **Push-To-Talk Voice Assistant**: Records WebM audio chunks directly from the React UI, uses OpenAI Whisper API to transcribe, and triggers automatic multi-agent routing.
5. **Playwright Automation Agent**: Executes headed browser tasks (Google Search, RemoteOK job searches, form-filling, or page scraping) and displays structured markdown results.
6. **Multi-Agent Orchestrator**: Uses a Router Agent to delegate queries to specialized agents (Vision, Coding, Automation, Research, Memory, or General).
7. **Semantic Memory Fallback**: Integrates ChromaDB vector database. If ChromaDB is offline, it drops back to a custom, thread-safe in-memory vector index computing cosine similarity over OpenAI embeddings.

---

## System Architecture

The project splits concerns between OS window management (Electron main process) and heavy orchestrations/database drivers (local Node.js server) communicating over secure WebSockets.

```mermaid
graph TD
    subgraph Client [Desktop Client]
        Bubble[Floating Bubble Window] -->|Click Event| MainPanel[Chat Drawer Panel]
        MainPanel -->|Web Audio API| Mic[Microphone Capture]
        MainPanel -->|IPC Bridge| Preload[Preload Script]
        Preload -->|desktopCapturer| MainProcess[Electron Main Process]
    end

    subgraph Backend [Local Express & WS Server]
        WSServer[WebSocket Hub] <-->|WebSockets| MainPanel
        Orchestrator[Agent Orchestrator] <--> WSServer
        Router[Router Agent] <--> Orchestrator

        %% Agents
        Router --> VisionAgent[Vision Agent]
        Router --> CodingAgent[Coding Agent]
        Router --> AutomationAgent[Automation Agent]
        Router --> ResearchAgent[Research Agent]
        
        %% Integrations
        AutomationAgent --> Playwright[Playwright Browser]
        Orchestrator --> OpenAI[OpenAI API GPT-4o / Whisper]
        
        %% Databases
        Orchestrator --> DB[PostgreSQL Connection Pool]
        Orchestrator --> VectorDB[ChromaDB / In-Memory Index]
    end
```

---

## Local Development Setup

### 1. Prerequisites
- **Node.js**: v20 or later
- **Docker**: (Optional, but recommended for PostgreSQL & ChromaDB services)

### 2. Installation
Clone the repository and install all dependencies:
```bash
# Install core dependencies
npm install

# Download Playwright browsers
npm run install:playwright
```

### 3. Environment Setup
Copy the `.env.example` file and fill in your API credentials:
```bash
cp .env.example .env
```
Ensure you set your `OPENAI_API_KEY` inside `.env`.

### 4. Running Backend Services (Docker)
Start PostgreSQL and ChromaDB containers:
```bash
docker-compose up -d
```
*Note: If Docker is not running, the application will launch and automatically fall back to an in-memory SQL logger and local in-memory vector index.*

### 5. Launching the App
Run the server, frontend server, and Electron shell concurrently:
```bash
npm run dev:all
```

---

## Keyboard Shortcuts

- **Toggle Chat Drawer**: `Cmd+Shift+Space` (or `Ctrl+Shift+Space`)
- **Push-To-Talk Recording**: `Cmd+Shift+V` (or `Ctrl+Shift+V`)

---

## Multi-Agent Operations

- **Vision Agent**: Activated when an image is captured. Query: *"Convert this dashboard layout to HTML/Tailwind"* or *"Explain this compile error screenshot"*.
- **Coding Agent**: Activated for coding queries. Query: *"Write an async retry utility in TypeScript"*.
- **Automation Agent**: Activated for browser tasks. Query: *"Find remote AI engineering jobs on remoteok.com"*.
- **Research Agent**: Activated for deep analysis. Query: *"Compare glassmorphic UI patterns vs material design"*.

---

## Security Considerations

1. **API Keys**: OpenAI API keys are kept strictly inside the backend `.env` file and never exposed to the client-side Electron frame.
2. **Context Isolation**: Electron preload script sets `contextIsolation: true` and disables `nodeIntegration` in the renderer window to safeguard against arbitrary script injection.
3. **Database Security**: PostgreSQL uses parameterized queries via the `pg` client to avoid SQL Injection vulnerabilities.

---

## Production Scaling Recommendations

1. **Multi-User Multi-Tenancy**: Decouple the local Express server to host it in a cloud environment (e.g. AWS ECS / GCP Cloud Run) with Redis adapter for WebSockets scaling.
2. **Session Storage**: Migrate SQLite/in-memory session state to cloud vector databases (e.g. Pinecone or AWS Aurora PostgreSQL with pgvector).
3. **Playwright Queue**: For server-side Playwright execution, use an asynchronous job queue (e.g. BullMQ with Redis) to prevent multiple concurrent browser invocations from exhausting host memory.
