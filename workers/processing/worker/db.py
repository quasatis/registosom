from __future__ import annotations

import os

import pymysql
from pymysql.cursors import DictCursor


def connect():
    return pymysql.connect(
        host=os.environ.get("ACR_DATABASE_HOST", "mysql"),
        port=int(os.environ.get("ACR_DATABASE_PORT", "3306")),
        user=os.environ.get("ACR_DATABASE_USER", "acr"),
        password=os.environ.get("ACR_DATABASE_PASSWORD", "acr_local"),
        database=os.environ.get("ACR_DATABASE_NAME", "acr"),
        charset="utf8mb4",
        cursorclass=DictCursor,
        autocommit=True,
    )
