# ADR 0001 — Marcos espectrais

O extractor experimental usa marcos espectrais no perfil `perfil-1`: mono, 11025 Hz, FFT 1024, salto 256, pares `(f1, f2, delta_t)` no formato `u32:f1_10_f2_10_dt_10`. A frequência é quantizada de dois em dois bins. O índice guarda quatro fases temporais do mesmo áudio para um corte não alinhado ao salto continuar a coincidir.

É uma hipótese de investigação, não um algoritmo fechado. A pontuação guardada é `alignment_votes`. Não é uma probabilidade. Um resultado desconhecido não é empurrado para o candidato mais próximo.

Fingerprints de outro perfil ou extractor não entram no mesmo índice.
