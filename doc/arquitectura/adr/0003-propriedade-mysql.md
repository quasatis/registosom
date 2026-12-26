# ADR 0003 — Duas bases no mesmo MySQL

Há um servidor MySQL 8 e duas bases.

- `strapi` pertence só ao `registosom-backend`.
- `acr` pertence só ao serviço de domínio e ao worker.

O domínio lê e altera o repertório pela API do Strapi, com um token de servidor. Não executa SQL na base `strapi`. O estado do fingerprint não é um campo do Strapi, para que um editor não possa marcar uma gravação como indexada à mão.
