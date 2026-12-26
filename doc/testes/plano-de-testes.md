# Plano de testes

Os excertos de desenvolvimento, validação e teste final não se repetem. O conjunto sintético usado nos testes automáticos é gerado em código, com sementes fixas. O conjunto autorizado real, quando existir, fica em `datasets/autorizado/` e não entra no git.

Manifesto autorizado:

```json
{
  "items": [
    {
      "itemKey": "q1",
      "audio": "q1.wav",
      "label": "match",
      "expectedRecordingId": "documentId",
      "expectedOffsetMs": 0
    }
  ]
}
```

`label` pode ser `match`, `unknown`, `ambiguous` ou `insufficient`.

Testes que fecham esta fase:

- O mesmo PCM produz os mesmos hashes.
- Um excerto de uma referência indexada é aceite com desvio próximo do corte.
- Ruído fica `unknown`.
- Silêncio ou um clip curto fica `insufficient_signal`.
- Uma referência deixada de fora do índice não é escolhida como a mais próxima.
- Duas referências idênticas produzem `ambiguous`.
- A avaliação sintética repetida conserva decisões e métricas, excepto a latência de parede.
- Um lote com um ficheiro inválido não é reportado como sucesso total.
- A mesma chave e o mesmo checksum não criam outra gravação. A mesma chave com outro corpo responde 409.
- Um utilizador da organização externa não lê gravações do piloto.
- Mudar limiares grava o motivo e a versão anterior.
- Janelas sobrepostas unem-se na cobertura; a duração captada não é a soma das janelas.
- Um período sem janelas aparece como sem captação e não como ausência de música.
- Um utilizador da organização externa não lê o relatório de utilização do piloto.
- A exportação CSV, Excel e PDF do relatório conserva os filtros, a data de geração e a versão, e inclui todas as passagens e janelas sem identificação do período.
