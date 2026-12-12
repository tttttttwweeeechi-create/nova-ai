# KingA/S

KingA/S is a mobile-friendly AI assistant with General, Coding, Study, Research, Creative, and Writing modes.

## Features
- Responsive chat interface
- General assistant, coding, tutoring, research, creative, and writing modes
- Browser-local conversation history and editable memory
- Export chats as text
- Text/code file attachments (up to 500 KB)
- Server-side AI provider connection; API keys stay off the frontend
- API status indicator

## Image and video generation\n- Uses fal Model APIs through a server-side proxy. Set `FAL_KEY` privately in Render; never expose it in browser code or GitHub.\n- Default image model: `fal-ai/nano-banana-2`. Default video model: `wan/v2.6/text-to-video`. Both can be overridden with `FAL_IMAGE_MODEL` and `FAL_VIDEO_MODEL`.\n- Media generation is pay-per-use through fal. Check current model pricing and account limits before generating. Generated media URLs may expire according to provider retention settings.\n\n## Run locally or deploy
1. Use Node.js 18 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Set `AI_API_KEY` privately in your server environment.
5. The default provider endpoint is `https://api.groq.com/openai/v1` and the default model is `openai/gpt-oss-120b`. You can override these with `AI_BASE_URL` and `AI_MODEL`.
6. Run `npm start` and open the hosted HTTPS URL.

## Render setup
In the Render service's Environment page, add `AI_API_KEY` with the provider key. Keep it private: never put it in GitHub, browser JavaScript, or messages. The app already has the provider endpoint and model configured.

## Notes
Live AI responses require a valid compatible provider API key. Provider access, free quotas, and charges depend on the provider's current terms. Chat history and memory are stored in the current browser only. Attachments currently support text/code files, not PDF or Word documents. Research mode can help analyze information but does not currently perform live web searches.
