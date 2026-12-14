"""Vercel serverless ASGI entrypoint mounted under /backend."""

import os

# Avoid spawning infinite background polling loops inside serverless functions.
os.environ.setdefault("SIMULATION_WORKER_ENABLED", "false")

from app.main import create_app  # noqa: E402


class _StripBackendPrefixMiddleware:
    def __init__(self, asgi_app, prefix: str = "/backend"):
        self.asgi_app = asgi_app
        self.prefix = prefix

    async def __call__(self, scope, receive, send):
        if scope["type"] in {"http", "websocket"}:
            path = scope.get("path", "")
            if path == self.prefix or path.startswith(self.prefix + "/"):
                stripped = path[len(self.prefix) :] or "/"
                scope = {**scope, "path": stripped, "root_path": self.prefix}
        await self.asgi_app(scope, receive, send)


app = create_app()
app.root_path = "/backend"
app.add_middleware(_StripBackendPrefixMiddleware, prefix="/backend")
