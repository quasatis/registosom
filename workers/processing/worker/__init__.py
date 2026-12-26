from __future__ import annotations

import threading

import uvicorn

from worker.api import app
from worker.poll import poll_forever


def main() -> None:
    threading.Thread(target=poll_forever, daemon=True).start()
    uvicorn.run(app, host="0.0.0.0", port=8080)


if __name__ == "__main__":
    main()
