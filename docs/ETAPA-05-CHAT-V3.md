# Migração de segurança do chat FERV
## Implementação isolada
- O backend de autorização está em server/chat-v3/authority.cjs. Não está exposto por HTTP nem conectado ao chat V2. Firebase Admin Auth deve validar token com revogação; o UID é derivado do token. Operações sensíveis exigem autenticação recente.
- Cada aparelho tem chave de assinatura Ed25519 própria. O servidor aloca IDs, emite desafios vinculados à operação/conta/corpo, verifica assinatura e consome desafio atomicamente. Vincular exige prova de aparelho ativo e do novo aparelho. Revogar invalida operações subsequentes daquele aparelho no V3. Não revoga a chave V2 já copiada.
- Rotação monotônica de material público e consumo transacional de pré-chaves descartáveis. O backend não aceita chaves privadas nem conteúdo de mensagens. Os campos públicos são deliberadamente limitados a uma base de 32 bytes para avaliação; NÃO constituem bundles Signal/PQXDH completos. Sem prova de protocolo e vínculo criptográfico completo, não utilizar para sessões de produção.
- As coleções V3 estão fechadas a todos os clientes por regras Firestore. Testes exercitam concorrência e autorização no emulador com identidades fictícias.
## Próximos requisitos bloqueantes
1. Selecionar biblioteca de protocolo ratchet com licença e auditoria verificadas, compatível com Expo e web. Libsignal oficial é candidato para Android via bindings nativos, com análise de AGPL. OpenE2EE é candidato TypeScript, mas requer avaliação da auditoria e adaptador de relay. Não contratar serviço.
2. Integrar bundles assinados, pré-chaves pós-quânticas quando exigidas pelo motor e estado ratchet em banco local cifrado; transação local para cada avanço de sessão. Nunca reutilizar a identidade estática V2 como fallback de envio V3.
3. Publicar endpoint próprio com autenticação por dispositivo, limite de requisições, proteção de replay, limpeza de desafios expirados, entrega por destinatário/aparelho e revogação inclusive em envios concorrentes. A autoridade implementada é uma fundação de teste, não o endpoint.
4. Migrar histórico V2 para arquivo cifrado local, mantendo aviso de que ele não adquire sigilo futuro retroativamente. Não copiar sessões ratchet entre dispositivos; transferência de histórico é separada, explicitamente autorizada.
5. Testar dois aparelhos, web HTTPS, desconexão, mensagens fora de ordem, recuperação, revogação, rotação e comprometimento de chave. Realizar auditoria independente. 
## Estado
V2 possui 82 testes aprovados, mas não atende sigilo futuro nem revogação individual. V3 é isolado, não ativar em produção. Não considerar etapa 05 concluída integralmente.
