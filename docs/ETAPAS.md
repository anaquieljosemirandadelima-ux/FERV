# FERV — Plano de conclusão 01 a 10
Este quadro substitui o plano antigo de 12 itens, que descrevia a primeira versão. Implementação, teste automatizado e liberação real são estados diferentes.

| Fase | Escopo | Critério de fechamento |
|---|---|---|
| 01 | Infraestrutura, design e navegação | Código unificado na main; build Android e Web; ambiente real configurado. |
| 02 | Autenticação e cadastro | Google OAuth em dois aparelhos, dados privados, idade autodeclarada, aceite informado e política aprovada. |
| 03 | Descoberta GPS | Permissão, localização aproximada, revogação, filtros e teste de rede/dispositivo. |
| 04 | Interações | Curtidas, favoritos, solicitações, bloqueio, denúncia e validação entre contas reais. |
| 05 | Chat e criptografia | Relay HTTPS operacional, autorização, mensagens e recuperação; revisão criptográfica e histórico legado. |
| 06 | Mídias, álbuns e P2P | Anexos, consentimento, integridade, revogação e teste em redes diferentes. |
| 07 | Notificações e presença | FCM real em Android, histórico, contagem, silêncio, revogação e logout. |
| 08 | Chamadas | Áudio/vídeo, aceite, recusa e encerramento; validar limitações reais de NAT, segundo plano e IP. |
| 09 | Segurança, privacidade e administração | Moderação, regras, exclusão, limpeza local, revisão de dependências e política pública aprovada. |
| 10 | Validação geral e APK definitivo | Todas as fases acima comprovadas; assinatura permanente, APK instalável, main, publicação e testes reais. |

## Evidências anteriores
O commit 1e4a97e3c383798fff6211a849665e88744c3a1a obteve 113 testes aprovados (73 aplicativo + 40 regras Firestore) e builds JavaScript Android/Web. Isso não comprova funcionamento em produção. A etapa 10 não está liberada. O APK anterior não inclui todas as fases.

## Restrições
Sem contratação de serviços, cartão ou migração ao Blaze. Sem TURN contratado: chamadas P2P podem falhar em algumas redes. Push Android somente; não prometer toque nativo com app encerrado. Sem declarar conformidade jurídica ou auditoria criptográfica independente inexistente. Não desabilitar controles de segurança para obter build verde.

Veja [Fase 10](ETAPA-10-LIBERACAO.md), [fases 06–07](ETAPAS-06-07.md), [fases 08–09](ETAPAS-08-09.md) e [retenção operacional](RETENCAO-OPERACIONAL.md).
