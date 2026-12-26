# Modelo de ameaças da fase experimental

- Acesso cruzado entre organizações. As consultas filtram pela filiação da sessão, não por um campo do cliente.
- Indexação sem autorização. O worker volta a ler o estado no Strapi antes de publicar o índice.
- Mistura de fingerprints incompatíveis. O índice recusa outro perfil ou extractor.
- Segredos no repositório. As palavras-passe locais estão no exemplo de ambiente e não são credenciais de produção. O token da API do Strapi é escrito num volume, não no código.
- Áudio ou palavras-passe em registos. O auditoria guarda motivo e valores de negócio. Os registos do serviço não devem incluir o corpo do áudio nem o token.
- Reenvio que duplica gravações ou detecções. A chave de idempotência e o checksum do asset travam a repetição. A mesma chave com outro conteúdo responde 409.
