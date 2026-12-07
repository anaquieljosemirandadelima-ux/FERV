# FERV — Proposta de Termos de Uso, Política de Privacidade e retenção

**Estado: PROPOSTA. Não aprovada. Não publicada no aplicativo.**
Este texto descreve o funcionamento real do código (branch `ferv-integracao`). Não é parecer jurídico nem declaração de conformidade com a LGPD. Campos marcados `[PREENCHER]` exigem informação do proprietário; trechos marcados `[VALIDAR]` exigem revisão jurídica antes da publicação. Nenhum dado de controlador, CNPJ ou contato foi inventado.

## Dados que o proprietário precisa fornecer
- Nome/razão social do controlador: `[PREENCHER]`
- CPF/CNPJ (se aplicável): `[PREENCHER]`
- Canal oficial para direitos do titular (e-mail ou formulário): `[PREENCHER]`
- Encarregado (DPO) ou justificativa de dispensa: `[PREENCHER]` `[VALIDAR]`
- Versão e data efetiva: `[PREENCHER na aprovação]`
- Prazos de retenção da seção 4 marcados como sugestão: `[APROVAR ou ALTERAR]`

---

## 1. Termos de Uso (proposta)

1. **Idade.** O FERV é exclusivo para maiores de 18 anos. A data de nascimento é autodeclarada no cadastro; o FERV não faz verificação documental de identidade.
2. **Conta.** O acesso usa login Google via Firebase Authentication. Use somente a sua própria conta e não se passe por outra pessoa.
3. **Conduta.** É proibido assediar, ameaçar, expor dados de terceiros, enviar conteúdo sem consentimento ou contornar bloqueios. Recusas e bloqueios devem ser respeitados.
4. **Denúncias e moderação.** Usuários podem denunciar perfis. Moderadores designados administrativamente analisam a denúncia e podem suspender ou reativar contas. A decisão é registrada em auditoria. Moderadores não recebem o conteúdo cifrado das conversas.
5. **Funcionamento e limites.** Chamadas e transferências diretas (WebRTC) podem falhar em redes restritivas, pois o FERV não usa servidor TURN. Notificações dependem das permissões e do sistema Android; não há garantia de entrega com o aplicativo forçado a parar. Não há garantia de disponibilidade contínua.
6. **Exclusão.** O usuário pode solicitar a exclusão da conta na Central de privacidade, digitando EXCLUIR após autenticação recente.
7. **Alterações.** Mudanças relevantes destes termos serão apresentadas no aplicativo para novo aceite. `[VALIDAR]`
8. **Contato.** `[PREENCHER]`

## 2. Política de Privacidade (proposta)

### 2.1 Dados tratados, finalidade e local
| Categoria | Dados | Finalidade | Onde fica | Quem acessa |
|---|---|---|---|---|
| Conta (privado) | UID, e-mail, data de nascimento, versão/data do aceite | Login, maioridade, registro de aceite | Firebase Auth e `users/{uid}` | Titular e servidor |
| Perfil (visível) | Nome, idade, foto, campos preenchidos, visibilidade | Exibição a pessoas cadastradas | `profiles/{uid}` | Usuários cadastrados elegíveis |
| Localização aproximada | Geohash de 5 caracteres (célula de alguns km), horário | Pessoas por perto em faixas de 5 km | `discoveries/{uid}` | Somente o servidor; clientes não leem geohash de terceiros |
| Presença | Ativo/inativo e horário | Indicar atividade recente | `presence/{uid}` | Contatos autorizados |
| Interações | Curtidas, favoritos privados, solicitações, bloqueios | Funções sociais | `likes`, `requests`, `users/{uid}/…` | Participantes; bloqueios só o autor |
| Conversas | Conteúdo cifrado por aparelho, metadados de entrega | Chat | Aparelho (cofre local) e fila de transporte no servidor | Conteúdo: apenas aparelhos participantes |
| Arquivos | Mídia cifrada, tamanho, prazo | Anexos e álbuns privados | `chatV3Media` | Servidor guarda somente ciphertext |
| Chamadas/P2P | Sinalização (SDP), endereço IP visto pelo contato | Conexão direta | `chatV3Calls`, `chatV3P2P` | Participantes; servidor vê sinalização |
| Notificações | Token FCM | Avisos genéricos sem conteúdo | `chatV3PushTokens` | Servidor e Google FCM |
| Segurança | Denúncias, decisões de moderação, restrições, pedidos de exclusão | Moderação, prevenção de abuso, comprovação de pedido | `reports`, `moderationAudit`, `accountRestrictions`, `privacyRequests` | Servidor e moderadores |

### 2.2 Operadores e transferências
Google Firebase (Auth, Firestore, Cloud Messaging) e o provedor de hospedagem Web/servidor `[PREENCHER]`. Os dados podem ser processados fora do Brasil conforme a infraestrutura do Google. `[VALIDAR base legal e cláusulas de transferência]`

### 2.3 Base legal
`[VALIDAR]` — não definida por este documento. Sugere-se avaliação jurídica para: execução do serviço solicitado pelo titular; legítimo interesse para segurança e moderação; e cumprimento de obrigação legal (por exemplo, guarda de registros de acesso a aplicações prevista no Marco Civil da Internet, art. 15).

### 2.4 Dados potencialmente sensíveis
O perfil é preenchido livremente e pode revelar informações sensíveis por escolha do titular. O FERV não exige esse tipo de dado. `[VALIDAR necessidade de consentimento específico]`

### 2.5 Direitos do titular
Acesso, correção (edição do perfil), exclusão (Central de privacidade) e demais direitos da LGPD pelo canal `[PREENCHER]`. Limitações reais: cópias já recebidas ou exportadas por outras pessoas e históricos locais em outros aparelhos não podem ser apagados remotamente; não há garantia de sobrescrita forense da memória do aparelho.

### 2.6 Segurança
Chat cifrado por aparelho (protocolo baseado em Signal via SDK `@open-e2ee/signal-protocol-sdk`), armazenamento local cifrado, regras Firestore com negação padrão, autenticação recente para ações sensíveis e proteção de captura de tela no Android quando suportada. **Não houve auditoria criptográfica independente**; a política não deve afirmar o contrário.

## 3. Prazos técnicos já implementados (confirmados no código)
| Dado | Prazo | Arquivo |
|---|---|---|
| Desafio de autenticação | 120 s | `server/chat-v3/authority.cjs` |
| Sinalização P2P | 3 min | `server/chat-v3/p2p.cjs` |
| Convite de chamada / lease / duração máxima | 60 s / 90 s / 30 min | `server/chat-v3/calls.cjs` |
| Upload incompleto / anexo comum | 30 min / 7 dias | `server/chat-v3/media.cjs` |
| Token FCM sem renovação | 30 dias | `server/chat-v3/push.cjs` |
| Evento social elegível a push | 24 h | `server/chat-v3/push.cjs` |
| Metadados de job de push concluído/abandonado | 48 h | `server/chat-v3/retention.cjs` |
| Célula de descoberta / presença | 24 h / 5 min | `server/chat-v3/retention.cjs` |
| Álbum próprio | até remoção pelo titular | — |

## 4. Proposta de retenção para registros de segurança (NÃO ativada)
Nada abaixo está implementado como apagamento automático. Só ativar após aprovação explícita do controlador.

| Registro | Finalidade | Sugestão técnica | Tratamento após prazo | Observação |
|---|---|---|---|---|
| Denúncias (`reports`) | Moderação e reincidência | `[APROVAR]` ex.: 6 meses após decisão | Eliminar | Preservar se houver ordem judicial ou investigação |
| Decisões e auditoria (`moderationReviews`, `moderationAudit`) | Prestação de contas da moderação | `[APROVAR]` ex.: 6 meses após a última decisão do caso | Anonimizar UIDs | Append-only até expirar |
| Restrição residual (`accountRestrictions`) | Rejeitar tokens antigos após exclusão/suspensão | `[APROVAR]` ex.: 30 dias após exclusão concluída (tokens Firebase expiram em 1 h; sessões revogadas) | Eliminar | Um novo login Google após exclusão gera novo UID; a restrição antiga não o bloqueia |
| Pedido de exclusão (`privacyRequests`) | Comprovar atendimento | `[APROVAR]` | Manter só estado e datas | Não contém conteúdo |
| Bloqueios feitos por terceiros contra conta excluída | Dados do terceiro | Mantidos até o terceiro remover | — | Pertencem a outra conta |
| Favoritos de terceiros apontando para conta excluída | Dados do terceiro | Mantidos; o perfil apontado já não existe | — | Firestore não permite localizar por ID de documento em grupo sem campo adicional |

## 5. Integração no aplicativo (após aprovação)
Hoje o app exibe `src/lib/operationalNotices.ts` (avisos técnicos) no cadastro e em Privacidade. Após aprovação: incluir versão e data efetiva, atualizar o aviso "Política definitiva" e registrar novo aceite para contas antigas sem presumir consentimento.
