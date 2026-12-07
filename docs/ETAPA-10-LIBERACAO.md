# FERV — Fase 10: critérios da entrega definitiva
A entrega é indivisível; nenhum APK de teste é o produto final. A aprovação requer evidências por commit.

## Verificações automatizadas
- Testes de aplicação e autorização Firestore, TypeScript, exportação Android/Web, prebuild nativo, auditoria de dependências.
- Pipeline APK exige projeto fervo-c7b72, chat V3 ativo, origem HTTPS do relay e respostas 401 anônimas nas rotas protegidas. A sondagem não autentica usuários e não comprova permissões de execução.
- A assinatura exige FERV_ANDROID_SIGNING, certificado SHA-1 registrado no Firebase, nome FERV, pacote com.fervo.app, arquitetura ARM64 e verificação SHA-256.
- O artefato de release inclui APK, verificação de assinatura, metadados e checksum. Nunca imprimir ou incluir credenciais.

## Evidências obrigatórias de execução
- Firebase Admin com permissões Auth (incluindo exclusão), Firestore CRUD, FCM; regras e índices remotos coerentes.
- Relay HTTPS operacional com outbox e workers; autenticação real, autorização por aparelho e revogação. Não contratar infraestrutura.
- Duas contas sintéticas em dois aparelhos físicos: login, GPS/revogação, curtidas, solicitações, chat, anexos, álbuns, FCM em segundo plano, chamadas em Wi-Fi/dados móveis, bloqueio, logout, suspensão e exclusão.
- Revisão de segurança/criptografia, retenção aprovada e avisos públicos definitivos; limpeza local de registros legados conforme inventário possível.
- Integrar mudanças verificadas à main preservando histórico; configurar variáveis de produção Vercel e testar URL real. Gerar APK final assinado e confirmar instalação/atualização.
- Nenhuma aprovação fictícia baseada apenas em compilação ou testes simulados.

## Estado conhecido
Firebase Admin runtime ausente (sondagem anterior falhou), assinatura permanente ausente (build anterior falhou), acesso de configuração Vercel retornou 403. Não há evidência de validação física. Não remover os bloqueios de segurança; não publicar versão incompleta como definitiva.
