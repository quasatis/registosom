# ADR 0004 — Fila na tabela job

O processamento assíncrono usa a tabela `job` na base `acr`. Não há Redis nesta fase. A mesma chave de idempotência com outro conteúdo produz conflito. Aceitar o trabalho não significa que o processamento terminou.

O reconhecimento de um ficheiro submetido no portal é síncrono: o domínio chama o worker e só depois grava a detecção.
