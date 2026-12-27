# Morrow notes API

From the frontend directory, run `npm run dev` to start both the API and Vite frontend together. This keeps the frontend's `/api` proxy connected to the backend and avoids proxy `502` errors when the API is not running.

To run either service separately, start the API from this directory with `npm start` and the frontend from `frontend/` with `npm run dev`. The API listens on port `3000` by default. Set `PORT` to change the port and `NOTES_FILE` to change where the JSON data file is stored.

For production, the frontend Nginx container proxies `/api` requests to the `backend` service on the Compose network. Rebuild and restart both services from the repository root after deploying changes:

```sh
docker compose up --build -d
```

The API persists notes to `backend/data/notes.json` and exposes:

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/notes` | List notes; optional `?q=term` search |
| `POST` | `/api/notes` | Create a note with optional `title`, `content`, and `category` |
| `PATCH` | `/api/notes/:id` | Update `title`, `content`, `category`, and/or `pinned` |
| `DELETE` | `/api/notes/:id` | Delete a note |
| `GET` | `/api` | API health check |

Categories are `Personal`, `Work`, and `Ideas`. Note responses include `id`, `title`, `content`, `category`, `pinned`, `createdAt`, and `updatedAt`. The Vite development server proxies `/api` to `http://localhost:3000`; set `API_PROXY_TARGET` to use another backend address.

Run the API test suite from this directory with `npm test`. Tests use a temporary data file and port; they do not modify the app's notes.
