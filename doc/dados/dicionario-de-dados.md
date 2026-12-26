# Dicionário de dados

Instantes em UTC. A interface mostra `Africa/Luanda`. Identificadores opacos. A gravação não é uma obra: não há tabela de obras nesta fase.

## Strapi, base `strapi`

```mermaid
erDiagram
  organisation ||--o{ recording : owns
  organisation {
    string name
  }
  recording {
    string documentId
    string title
    string artist
    string versionLabel
    int durationMs
    string origin
    string isrc
    string authorizationStatus
    string purpose
    string restrictions
  }
```

`authorizationStatus`: `missing`, `authorized`, `suspended`. Rascunho e publicação do Strapi estão desligados.

## Domínio, base `acr`

`recording_document_id` aponta ao documento Strapi e não é chave estrangeira entre bases.

- `organisation_ref` — cópia do identificador e do nome para autorizar pedidos.
- `portal_user`, `membership`, `session` — acesso ao portal.
- `reference_asset` — checksum SHA-256, chave no MinIO, formato e duração. Unicidade por organização e checksum.
- `fingerprint_version` — estados `received`, `validated`, `processing`, `indexed`, `rejected`, `suspended`.
- `index_publication` — versão activa ou substituída.
- `recognition_scenario` — limiares versionados. Uma alteração cria outra versão.
- `detection` — decisão, votos, desvio, versões e parâmetros usados.
- `evaluation_dataset`, `evaluation_run`, `evaluation_item` — avaliação reproduzível.
- `import_batch`, `import_item` — lote e erros por item.
- `audit_event` — actor, instante, motivo, antes e depois. Sem segredos nem áudio.
- `job` — fila. A chave de idempotência é única por organização.
- `monitor_source` — fonte de monitorização: nome, tipo (`stream`, `device`, `browser`), localizador e estado.
- `monitor_window` — janela de áudio recebida, com decisão do motor quando o reconhecimento termina.
- `airplay` — passagem agregada depois de duas janelas aceites seguidas da mesma gravação.
- `coverage_interval` — união dos intervalos das janelas recebidas por fonte. O relatório usa esta união; o tempo sem intervalo é sem captação, não ausência de música.

A indexação só inclui gravações `authorized` e fingerprints do perfil `perfil-1`.
