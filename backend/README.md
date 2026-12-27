# Morrow notes API

Start the API from this directory with `npm start`. It listens on port `3000` by default. Set `PORT` to change the port and `NOTES_FILE` to change where the JSON data file is stored.

The API persists notes to `backend/data/notes.json` and exposes:

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/notes` | List notes; optional `?q=term` search |
| `POST` | `/api/notes` | Create a note with optional `title`, `content`, and `category` |
| `PATCH` | `/api/notes/:id` | Update `title`, `content`, `category`, and/or `pinned` |
| `DELETE` | `/api/notes/:id` | Delete a note |
| `GET` | `/api` | API health check |

Categories are `Personal`, `Work`, and `Ideas`. Note responses include `id`, `title`, `content`, `category`, `pinned`, `createdAt`, and `updatedAt`. The Vite development server proxies `/api` to `http://localhost:3000`; set `API_PROXY_TARGET` to use another backend address.
