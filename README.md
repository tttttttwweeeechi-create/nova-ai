# NOVA AI

A mobile-friendly AI assistant with General, Coding, and Study modes.

## Features
- Responsive chat interface
- Browser-local conversation history
- User-editable memory context
- Export chats as text
- Text/code file attachments (up to 500 KB)
- Server-side AI provider proxy; API keys stay off the frontend

## Run locally or deploy
1. Use Node.js 18 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Set `AI_API_KEY`, `AI_BASE_URL`, and `AI_MODEL` privately in your server environment.
5. Run `npm start` and open the hosted HTTPS URL.

## Notes
Live AI responses require a compatible provider API key. Never commit `.env` or expose API keys in browser code. Chat history and memory are stored in the current browser only. Attachments currently support text/code files, not PDF or Word documents.
