# ADR 0002 — Índice SQLite versionado

Cada publicação de índice é um ficheiro SQLite de postings, guardado no MinIO. O MySQL da base `acr` guarda a versão, o perfil, o extractor e o apontador activo.

Reactivar uma publicação anterior muda o apontador. Não apaga o histórico. Uma publicação com perfil ou extractor diferente é recusada.
