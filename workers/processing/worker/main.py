from __future__ import annotations

import os
import threading
import time

import uvicorn

from worker.api import app
from worker.poll import poll_forever


def main() -> None:
    wait_for_token()
    threading.Thread(target=poll_forever, daemon=True).start()
    uvicorn.run(app, host="0.0.0.0", port=8080)


def wait_for_token() -> None:
    path = os.environ.get("STRAPI_TOKEN_FILE", "/shared/api-token")
    while True:
        if os.path.exists(path):
            with open(path, encoding="utf-8") as handle:
                if handle.read().strip():
                    return
        time.sleep(3)


if __name__ == "__main__":
    main()
